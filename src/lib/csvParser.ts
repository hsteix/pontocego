import Papa from 'papaparse';
import {
  BreakdownDimensionKey,
  LocalityRecord,
  UF_BY_CODE,
  UF_BY_SIGLA,
} from '../types/data';

export type UploadScope = 'brasil_completo' | 'municipios' | 'brasil';

export interface ParsedDatasetPreview {
  scope: UploadScope;
  detectedEncoding: string;
  detectedDelimiter: string;
  detectedFormat: 'csv-wide' | 'csv-long' | 'json';
  rowsTotal: number;
  rowsValid: number;
  years: number[];
  ufCodes: string[];
  dimensionsFound: BreakdownDimensionKey[];
  hasMonths: boolean;
  hasPopulation: boolean;
  warnings: string[];
  byYear: Record<number, Record<string, LocalityRecord>>;
  sampleRows: Array<{
    year: number;
    code: string;
    name: string;
    total: number;
    population?: number;
  }>;
}

export const BUILTIN_CSV_URLS: Array<{ url: string; fileName: string }> = [
  {
    url: '/assets/aistudio/bq-results-20261222-195008-1797969017851_fc5c5235.csv',
    fileName: 'bq-results-20261222-195008-1797969017851_fc5c5235.csv',
  },
  {
    url: '/assets/aistudio/bq-results-20261222-211854-1797974345464_26708653.csv',
    fileName: 'bq-results-20261222-211854-1797974345464_26708653.csv',
  },
  {
    url: '/assets/aistudio/bq-results-20261222-214317-1797975806604_fcc194fa.csv',
    fileName: 'bq-results-20261222-214317-1797975806604_fcc194fa.csv',
  },
  {
    // Base completa atualizada 1996–2024 com Escolaridade (carregada antes da versão com Faixa Etária)
    url: '/assets/aistudio/bq-results-20261222-233948-1797983359708_c90f5998.csv',
    fileName: 'bq-results-20261222-233948-1797983359708_c90f5998.csv',
  },
  {
    // Base completa atualizada 1996–2024 com Escolaridade + Faixa Etária (preservando 2025)
    url: '/assets/aistudio/bq-results-20261223-000712-1797984442811_5f6cda7b.csv',
    fileName: 'bq-results-20261223-000712-1797984442811_5f6cda7b.csv',
  },
  {
    // Complemento 2025 com Escolaridade + Faixa Etária (mesclado preservando total, população e demais recortes de 2025)
    url: '/assets/aistudio/bq-results-20261223-004327-1797986616357_67502a13.csv',
    fileName: 'bq-results-20261223-004327-1797986616357_67502a13.csv',
  },
  {
    // Complemento 1996–2025 com Obitos_Com_Lacuna e Intencao_Indeterminada (Y10–Y34), mesclado de forma não destrutiva
    url: '/assets/aistudio/ponto_cego_novas_colunas_1996_2025_a5c4cdb3.csv',
    fileName: 'ponto_cego_novas_colunas_1996_2025_a5c4cdb3.csv',
  },
];

export const BUILTIN_CSV_URL = BUILTIN_CSV_URLS[0].url;
export const POPULATION_BACKBONE_URL = '/assets/aistudio/populacao_municipios_1996_2025.csv';

export interface BuiltinDataset {
  brasilData: Record<number, Record<string, LocalityRecord>>;
  ufDataByCode: Record<string, Record<number, Record<string, LocalityRecord>>>;
  years: number[];
  availableUfs: Record<string, { sigla: string; name: string; years: number[]; municipalCount: number; updatedAt: string }>;
  availableDimensions: Partial<Record<BreakdownDimensionKey | 'meses', boolean>>;
  rowsValid: number;
}

function normalizeHeader(h: string): string {
  return h
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_');
}

function parseNumberSafe(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const s = String(val)
    .trim()
    .replace(/\s+/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Decodes ArrayBuffer trying UTF-8 strictly first, then Windows-1252 / ISO-8859-1.
 */
async function readFileWithSmartEncoding(file: File): Promise<{ text: string; encoding: string }> {
  const buffer = await file.arrayBuffer();
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return { text: utf8.replace(/^\uFEFF/, ''), encoding: 'UTF-8' };
  } catch {
    try {
      const win = new TextDecoder('windows-1252').decode(buffer);
      return { text: win, encoding: 'Windows-1252 / ISO-8859-1' };
    } catch {
      const fallback = new TextDecoder('iso-8859-1').decode(buffer);
      return { text: fallback, encoding: 'ISO-8859-1' };
    }
  }
}

const WIDE_DIMENSION_MAP: Array<{
  dim: BreakdownDimensionKey;
  category: string;
  aliases: string[];
}> = [
  // Gênero
  { dim: 'genero', category: 'Feminino', aliases: ['feminino', 'sexo_feminino', 'gen_feminino', 'fem', 'f'] },
  { dim: 'genero', category: 'Masculino', aliases: ['masculino', 'sexo_masculino', 'gen_masculino', 'masc', 'm'] },
  // Racial
  { dim: 'racial', category: 'Branca', aliases: ['branca', 'raca_branca', 'cor_branca'] },
  { dim: 'racial', category: 'Preta', aliases: ['preta', 'raca_preta', 'cor_preta'] },
  { dim: 'racial', category: 'Parda', aliases: ['parda', 'raca_parda', 'cor_parda'] },
  { dim: 'racial', category: 'Amarela', aliases: ['amarela', 'raca_amarela', 'cor_amarela'] },
  { dim: 'racial', category: 'Indígena', aliases: ['indigena', 'raca_indigena', 'ind_gena'] },
  {
    dim: 'racial',
    category: 'Ignorado',
    aliases: ['nulo', 'ignorado', 'branco_ignorado', 'raca_ignorada', 'sem_informacao'],
  },
  // Faixa etária
  { dim: 'faixaEtaria', category: '01-04', aliases: ['faixa_01_04', '01_04', 'idade_01_04', 'f_01_04', '1_4'] },
  { dim: 'faixaEtaria', category: '05-09', aliases: ['faixa_05_09', '05_09', 'idade_05_09', 'f_05_09', '5_9'] },
  { dim: 'faixaEtaria', category: '10-14', aliases: ['faixa_10_14', '10_14', 'idade_10_14', 'f_10_14'] },
  { dim: 'faixaEtaria', category: '15-19', aliases: ['faixa_15_19', '15_19', 'idade_15_19', 'f_15_19'] },
  { dim: 'faixaEtaria', category: '20-29', aliases: ['faixa_20_29', '20_29', 'idade_20_29', 'f_20_29'] },
  { dim: 'faixaEtaria', category: '30-39', aliases: ['faixa_30_39', '30_39', 'idade_30_39', 'f_30_39'] },
  { dim: 'faixaEtaria', category: '40-49', aliases: ['faixa_40_49', '40_49', 'idade_40_49', 'f_40_49'] },
  { dim: 'faixaEtaria', category: '50-59', aliases: ['faixa_50_59', '50_59', 'idade_50_59', 'f_50_59'] },
  { dim: 'faixaEtaria', category: '60-69', aliases: ['faixa_60_69', '60_69', 'idade_60_69', 'f_60_69'] },
  { dim: 'faixaEtaria', category: '70-79', aliases: ['faixa_70_79', '70_79', 'idade_70_79', 'f_70_79'] },
  { dim: 'faixaEtaria', category: '80+', aliases: ['faixa_80_mais', '80_mais', 'idade_80', '80', 'f_80'] },
  // Estado Civil
  { dim: 'estciv', category: 'Solteiro', aliases: ['solteiro', 'estciv_solteiro'] },
  { dim: 'estciv', category: 'Casado', aliases: ['casado', 'estciv_casado'] },
  { dim: 'estciv', category: 'Viúvo', aliases: ['viuvo', 'estciv_viuvo'] },
  { dim: 'estciv', category: 'Separado', aliases: ['separado', 'divorciado', 'estciv_separado'] },
  { dim: 'estciv', category: 'União Estável', aliases: ['uniao_estavel', 'uniao_consensual', 'estciv_uniao'] },
  { dim: 'estciv', category: 'Ignorado', aliases: ['estciv_ignorado'] },
  // Escolaridade (anos de estudo — SIM/DATASUS & Base dos Dados)
  { dim: 'esc2010', category: 'Sem Escolaridade', aliases: ['esc_nenhuma', 'sem_escolaridade', 'nenhuma', 'esc_0'] },
  { dim: 'esc2010', category: 'Fundamental I', aliases: ['esc_1_a_3', 'fundamental_1', 'fundamental_i', 'esc_fund1'] },
  { dim: 'esc2010', category: 'Fundamental II', aliases: ['esc_4_a_7', 'fundamental_2', 'fundamental_ii', 'esc_fund2'] },
  { dim: 'esc2010', category: 'Médio', aliases: ['esc_8_a_11', 'medio', 'ensino_medio', 'esc_medio'] },
  { dim: 'esc2010', category: 'Superior', aliases: ['esc_12_mais', 'superior', 'ensino_superior', 'esc_superior'] },
  { dim: 'esc2010', category: 'Ignorado', aliases: ['esc_nulo', 'esc_ignorado', 'escolaridade_ignorada'] },
  // Local de ocorrência
  { dim: 'lococor', category: 'Domicílio', aliases: ['domicilio', 'loc_domicilio'] },
  { dim: 'lococor', category: 'Hospital', aliases: ['hospital', 'loc_hospital'] },
  {
    dim: 'lococor',
    category: 'Estab. Saúde',
    aliases: ['estab_saude', 'loc_estab_saude', 'outro_estabelecimento_de_saude', 'outro_estab_saude'],
  },
  { dim: 'lococor', category: 'Via Pública', aliases: ['via_publica', 'loc_via_publica'] },
  {
    dim: 'lococor',
    category: 'Outros',
    aliases: ['outros', 'outros_locais', 'loc_outros', 'aldeia_indigena'],
  },
  { dim: 'lococor', category: 'Ignorado', aliases: ['loc_ignorado'] },
];

const LONG_DIMENSION_ALIASES: Record<string, BreakdownDimensionKey> = {
  genero: 'genero',
  sexo: 'genero',
  faixa_etaria: 'faixaEtaria',
  faixaetaria: 'faixaEtaria',
  idade: 'faixaEtaria',
  racial: 'racial',
  raca: 'racial',
  raca_cor: 'racial',
  cor: 'racial',
  estciv: 'estciv',
  estado_civil: 'estciv',
  esc2010: 'esc2010',
  escolaridade: 'esc2010',
  lococor: 'lococor',
  local_ocorrencia: 'lococor',
  renda: 'renda',
  faixa_renda: 'renda',
  moradia: 'moradia',
  situacao_moradia: 'moradia',
  identidade_genero: 'identidadeGenero',
  identidadegenero: 'identidadeGenero',
  antecedentes: 'antecedentes',
  antecedentes_criminais: 'antecedentes',
};

function normalizeCategoryLabel(dim: BreakdownDimensionKey, raw: string): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (dim === 'genero') {
    if (clean === 'f' || clean.startsWith('fem')) return 'Feminino';
    if (clean === 'm' || clean.startsWith('masc')) return 'Masculino';
  }
  if (dim === 'racial') {
    if (clean.startsWith('branc')) return 'Branca';
    if (clean.startsWith('pret')) return 'Preta';
    if (clean.startsWith('pard')) return 'Parda';
    if (clean.startsWith('amar')) return 'Amarela';
    if (clean.startsWith('ind')) return 'Indígena';
    if (clean.startsWith('ign') || clean === 'nulo' || clean === '') return 'Ignorado';
  }
  if (dim === 'estciv') {
    if (clean.startsWith('solt')) return 'Solteiro';
    if (clean.startsWith('cas')) return 'Casado';
    if (clean.startsWith('viuv')) return 'Viúvo';
    if (clean.startsWith('sep') || clean.startsWith('div')) return 'Separado';
    if (clean.includes('uniao')) return 'União Estável';
    return 'Ignorado';
  }
  if (dim === 'esc2010') {
    if (clean.includes('nenhum') || clean.includes('sem')) return 'Sem Escolaridade';
    if (clean.includes('1 a 3') || clean.includes('1_a_3') || clean.includes('fund') && clean.includes('1')) return 'Fundamental I';
    if (clean.includes('4 a 7') || clean.includes('4_a_7') || clean.includes('fund') && clean.includes('2')) return 'Fundamental II';
    if (clean.includes('8 a 11') || clean.includes('8_a_11') || clean.includes('medio')) return 'Médio';
    if (clean.includes('12') || clean.includes('superior')) return 'Superior';
    if (clean.includes('ign') || clean.includes('nul') || clean === '') return 'Ignorado';
  }
  if (dim === 'lococor') {
    if (clean.includes('dom')) return 'Domicílio';
    if (clean.includes('hosp')) return 'Hospital';
    if (clean.includes('estab') || clean.includes('saude')) return 'Estab. Saúde';
    if (clean.includes('via')) return 'Via Pública';
    if (clean.includes('out') || clean.includes('aldeia')) return 'Outros';
    return 'Ignorado';
  }
  return raw.trim() || 'Ignorado';
}

function resolveCode(
  rawCode: string,
  scope: UploadScope,
): { code: string; name?: string; ufCode?: string } | null {
  const trimmed = rawCode.trim();
  if (!trimmed) return null;

  if (scope === 'brasil') {
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length === 2 && UF_BY_CODE[digits]) {
      return { code: digits, name: UF_BY_CODE[digits].name, ufCode: digits };
    }
    const upper = trimmed.toUpperCase();
    if (UF_BY_SIGLA[upper]) {
      return { code: UF_BY_SIGLA[upper].code, name: UF_BY_SIGLA[upper].name, ufCode: UF_BY_SIGLA[upper].code };
    }
    return null;
  }

  // Municipalities ('municipios' and 'brasil_completo'): extract first 6 IBGE digits (DATASUS standard)
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length >= 6) {
    const code6 = digits.slice(0, 6);
    const ufCode = code6.slice(0, 2);
    if (scope === 'brasil_completo' && !UF_BY_CODE[ufCode]) {
      return null;
    }
    return { code: code6, ufCode };
  }
  return null;
}

const DIM_KEYS_FOR_ROLLUP: Array<BreakdownDimensionKey | 'meses'> = [
  'genero',
  'faixaEtaria',
  'racial',
  'estciv',
  'esc2010',
  'lococor',
  'meses',
  'renda',
  'moradia',
  'identidadeGenero',
  'antecedentes',
];

/**
 * Aggregates municipal records (6-digit IBGE codes) across all UFs into Brazil state-level records (2-digit UF codes).
 */
export function rollupMunicipalToBrasil(
  byYearMunicipal: Record<number, Record<string, LocalityRecord>>,
): Record<number, Record<string, LocalityRecord>> {
  const brasilByYear: Record<number, Record<string, LocalityRecord>> = {};

  for (const [yrStr, munMap] of Object.entries(byYearMunicipal)) {
    const yr = Number(yrStr);
    if (!Number.isInteger(yr)) continue;
    const statesMap: Record<string, LocalityRecord> = {};

    for (const [code6, mun] of Object.entries(munMap)) {
      const ufCode = code6.slice(0, 2);
      const ufInfo = UF_BY_CODE[ufCode];
      if (!ufInfo) continue;

      if (!statesMap[ufCode]) {
        statesMap[ufCode] = {
          name: ufInfo.name,
          total: 0,
          population: 0,
        };
      }
      const st = statesMap[ufCode];
      st.total += mun.total || 0;
      if (mun.population && mun.population > 0) {
        st.population = (st.population || 0) + mun.population;
      }
      if (mun.obitosComLacuna !== undefined) {
        st.obitosComLacuna = (st.obitosComLacuna ?? 0) + mun.obitosComLacuna;
        st.lacunaDenom = (st.lacunaDenom ?? 0) + (mun.lacunaDenom ?? mun.total ?? 0);
      }
      if (mun.intencaoIndeterminada !== undefined) {
        st.intencaoIndeterminada = (st.intencaoIndeterminada ?? 0) + mun.intencaoIndeterminada;
        st.intencaoDenom = (st.intencaoDenom ?? 0) + (mun.intencaoDenom ?? mun.total ?? 0);
      }

      for (const dimKey of DIM_KEYS_FOR_ROLLUP) {
        const src = mun[dimKey];
        if (!src) continue;
        if (!st[dimKey]) st[dimKey] = {};
        const dst = st[dimKey]!;
        for (const [cat, val] of Object.entries(src)) {
          if (val) dst[cat] = (dst[cat] || 0) + val;
        }
      }
    }

    // Remove zero placeholder population if no municipality provided population
    for (const st of Object.values(statesMap)) {
      if (!st.population || st.population <= 0) {
        delete st.population;
      }
    }

    if (Object.keys(statesMap).length > 0) {
      brasilByYear[yr] = statesMap;
    }
  }

  return brasilByYear;
}

/**
 * Splits a multi-UF municipal dataset (byYear -> code6 -> record) into ufCode -> byYear -> code6 -> record.
 */
export function splitMunicipalByUf(
  byYearMunicipal: Record<number, Record<string, LocalityRecord>>,
): Record<string, Record<number, Record<string, LocalityRecord>>> {
  const result: Record<string, Record<number, Record<string, LocalityRecord>>> = {};
  for (const [yrStr, munMap] of Object.entries(byYearMunicipal)) {
    const yr = Number(yrStr);
    if (!Number.isInteger(yr)) continue;
    for (const [code6, rec] of Object.entries(munMap)) {
      const ufCode = code6.slice(0, 2);
      if (!UF_BY_CODE[ufCode]) continue;
      if (!result[ufCode]) result[ufCode] = {};
      if (!result[ufCode][yr]) result[ufCode][yr] = {};
      result[ufCode][yr][code6] = rec;
    }
  }
  return result;
}

export async function parseUploadedFile(
  file: File,
  scope: UploadScope,
  fallbackUfCode?: string,
  fallbackYear?: number,
): Promise<ParsedDatasetPreview> {
  const { text, encoding } = await readFileWithSmartEncoding(file);
  return parseDatasetText(text, file.name, encoding, scope, fallbackUfCode, fallbackYear);
}

export function parseDatasetText(
  text: string,
  fileName: string,
  encoding: string,
  scope: UploadScope,
  fallbackUfCode?: string,
  fallbackYear?: number,
): ParsedDatasetPreview {
  const warnings: string[] = [];

  if (fileName.toLowerCase().endsWith('.json')) {
    const json = JSON.parse(text) as Record<string, unknown>;
    const byYear: Record<number, Record<string, LocalityRecord>> = {};
    const dimsSet = new Set<BreakdownDimensionKey>();
    const ufsSet = new Set<string>();
    let hasMonths = false;
    let hasPopulation = false;
    let rowsValid = 0;

    // Supports { dados: { "2022": { "330455": {...} } } } or direct { "2022": { ... } }
    const root = (json.dados && typeof json.dados === 'object' ? json.dados : json) as Record<
      string,
      Record<string, LocalityRecord>
    >;

    for (const [yrKey, locMap] of Object.entries(root)) {
      const yr = Number(yrKey);
      if (!Number.isInteger(yr) || yr < 1990 || yr > 2100 || !locMap || typeof locMap !== 'object') {
        continue;
      }
      if (!byYear[yr]) byYear[yr] = {};
      for (const [rawCode, rec] of Object.entries(locMap)) {
        const resolved = resolveCode(rawCode, scope);
        if (!resolved) {
          warnings.push(`Código ignorado (${rawCode}) no ano ${yr}.`);
          continue;
        }
        const safeRec: LocalityRecord = {
          name: rec.name || resolved.name || resolved.code,
          total: parseNumberSafe(rec.total),
          population:
            rec.population !== undefined ? parseNumberSafe(rec.population) : undefined,
          obitosComLacuna:
            rec.obitosComLacuna !== undefined ? parseNumberSafe(rec.obitosComLacuna) : undefined,
          intencaoIndeterminada:
            rec.intencaoIndeterminada !== undefined
              ? parseNumberSafe(rec.intencaoIndeterminada)
              : undefined,
        };
        if (safeRec.population && safeRec.population > 0) hasPopulation = true;
        if (rec.meses && Object.keys(rec.meses).length > 0) {
          safeRec.meses = rec.meses;
          hasMonths = true;
        }
        for (const dimKey of Object.values(LONG_DIMENSION_ALIASES)) {
          if (rec[dimKey] && Object.keys(rec[dimKey]!).length > 0) {
            safeRec[dimKey] = rec[dimKey];
            dimsSet.add(dimKey);
          }
        }
        byYear[yr][resolved.code] = safeRec;
        if (resolved.ufCode) ufsSet.add(resolved.ufCode);
        rowsValid += 1;
      }
    }

    const years = Object.keys(byYear)
      .map(Number)
      .sort((a, b) => a - b);
    const sampleRows = buildSampleRows(byYear);
    return {
      scope,
      detectedEncoding: encoding,
      detectedDelimiter: 'JSON',
      detectedFormat: 'json',
      rowsTotal: rowsValid,
      rowsValid,
      years,
      ufCodes: Array.from(ufsSet),
      dimensionsFound: Array.from(dimsSet),
      hasMonths,
      hasPopulation,
      warnings: warnings.slice(0, 12),
      byYear,
      sampleRows,
    };
  }

  // CSV parsing with auto-delimiter detection
  const parsed = Papa.parse<Record<string, unknown>>(text, {
    header: true,
    skipEmptyLines: true,
    delimitersToGuess: [';', ',', '\t', '|'],
  });

  const delimiter = parsed.meta.delimiter || ',';
  const rawFields = parsed.meta.fields || [];
  const normFields = rawFields.map((f) => ({ raw: f, norm: normalizeHeader(f) }));

  const findCol = (aliases: string[]): string | undefined => {
    for (const alias of aliases) {
      const hit = normFields.find((f) => f.norm === alias);
      if (hit) return hit.raw;
    }
    return undefined;
  };

  const findAllCols = (aliases: string[]): string[] => {
    const matched: string[] = [];
    for (const f of normFields) {
      if (aliases.includes(f.norm)) {
        matched.push(f.raw);
      }
    }
    return matched;
  };

  // Pre-compute month columns and wide breakdown column mappings once outside the row loop
  const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const detectedMonthCols: Array<{ raw: string; mm: string }> = [];
  for (const f of normFields) {
    const mIdx = monthNames.indexOf(f.norm);
    const mmMatch = f.norm.match(/^m(?:es)?_?(0?[1-9]|1[0-2])$/);
    if (mIdx >= 0 || mmMatch) {
      const mm =
        mIdx >= 0
          ? String(mIdx + 1).padStart(2, '0')
          : String(Number(mmMatch![1])).padStart(2, '0');
      detectedMonthCols.push({ raw: f.raw, mm });
    }
  }

  const activeWideMappings = WIDE_DIMENSION_MAP.map((mapping) => ({
    dim: mapping.dim,
    category: mapping.category,
    cols: findAllCols(mapping.aliases),
  })).filter((m) => m.cols.length > 0);

  const codeCol = findCol([
    'codigo_ibge',
    'cod_ibge',
    'id_municipio',
    'codmunres',
    'codmun',
    'codigo',
    'sigla_uf',
    'uf',
    'id_uf',
    'codigo_uf',
  ]);
  const nameCol = findCol(['nome', 'name', 'municipio', 'estado', 'localidade', 'nome_municipio']);
  const yearCol = findCol(['ano', 'year', 'nu_ano']);
  const totalCol = findCol(['total', 'obitos', 'todos', 'registros', 'count', 'valor', 'quantidade']);
  const popCol = findCol(['populacao', 'population', 'pop', 'pop_estimada', 'habitantes']);
  const obitosComLacunaCol = findCol([
    'obitos_com_lacuna',
    'obito_com_lacuna',
    'com_lacuna',
    'lacuna_total',
  ]);
  const intencaoIndetCol = findCol([
    'intencao_indeterminada',
    'intencao_indet',
    'y10_y34',
    'obitos_y10_y34',
  ]);
  const dimCol = findCol(['dimensao', 'dimension', 'variavel']);
  const catCol = findCol(['categoria', 'category', 'classe']);
  const monthCol = findCol(['mes', 'month', 'mes_ocorrencia']);

  const isLongFormat = Boolean(dimCol && catCol);
  if (!codeCol) {
    warnings.push(
      'Coluna de código IBGE não encontrada automaticamente (ex.: codigo_ibge, id_municipio, codmunres ou sigla_uf).',
    );
  }

  const byYear: Record<number, Record<string, LocalityRecord>> = {};
  const dimsSet = new Set<BreakdownDimensionKey>();
  const ufsSet = new Set<string>();
  let hasMonths = false;
  let hasPopulation = false;
  let rowsValid = 0;

  for (const row of parsed.data) {
    const rawCode = codeCol ? String(row[codeCol] ?? '') : '';
    const resolved = resolveCode(rawCode, scope);
    if (!resolved) {
      if (rawCode.trim()) {
        warnings.push(`Linha ignorada com código inválido: "${rawCode.trim()}"`);
      }
      continue;
    }

    if (scope === 'municipios' && fallbackUfCode && resolved.ufCode !== fallbackUfCode) {
      // Allow multi-UF upload if user picked "auto", otherwise warn
      if (warnings.length < 15) {
        warnings.push(
          `Código ${resolved.code} pertence à UF ${resolved.ufCode}, diferente da UF selecionada (${fallbackUfCode}).`,
        );
      }
    }

    const yr = yearCol ? Math.round(parseNumberSafe(row[yearCol])) : fallbackYear || 2022;
    if (!yr || yr < 1990 || yr > 2100) {
      warnings.push(`Ano inválido na linha do código ${resolved.code}.`);
      continue;
    }

    if (!byYear[yr]) byYear[yr] = {};
    if (!byYear[yr][resolved.code]) {
      byYear[yr][resolved.code] = {
        name:
          (nameCol ? String(row[nameCol] ?? '').trim() : '') ||
          resolved.name ||
          resolved.code,
        total: 0,
      };
    }

    const rec = byYear[yr][resolved.code];
    const nameFromRow = nameCol ? String(row[nameCol] ?? '').trim() : '';
    if (nameFromRow) rec.name = nameFromRow;

    if (popCol) {
      const pop = parseNumberSafe(row[popCol]);
      if (pop > 0) {
        rec.population = pop;
        hasPopulation = true;
      }
    }

    if (obitosComLacunaCol) {
      const rawLacuna = row[obitosComLacunaCol];
      if (rawLacuna !== undefined && rawLacuna !== null && String(rawLacuna).trim() !== '') {
        rec.obitosComLacuna = parseNumberSafe(rawLacuna);
      }
    }

    if (intencaoIndetCol) {
      const rawIndet = row[intencaoIndetCol];
      if (rawIndet !== undefined && rawIndet !== null && String(rawIndet).trim() !== '') {
        rec.intencaoIndeterminada = parseNumberSafe(rawIndet);
      }
    }

    if (isLongFormat && dimCol && catCol) {
      const rawDim = normalizeHeader(String(row[dimCol] ?? ''));
      const mappedDim = LONG_DIMENSION_ALIASES[rawDim];
      const val = parseNumberSafe(totalCol ? row[totalCol] : 0);
      if (rawDim === 'total') {
        rec.total += val;
      } else if (mappedDim) {
        const catLabel = normalizeCategoryLabel(mappedDim, String(row[catCol] ?? ''));
        if (!rec[mappedDim]) rec[mappedDim] = {};
        rec[mappedDim]![catLabel] = (rec[mappedDim]![catLabel] ?? 0) + val;
        dimsSet.add(mappedDim);
      } else if (rawDim === 'mes' || rawDim === 'meses') {
        const mm = String(Math.round(parseNumberSafe(row[catCol]))).padStart(2, '0');
        if (!rec.meses) rec.meses = {};
        rec.meses[mm] = (rec.meses[mm] ?? 0) + val;
        hasMonths = true;
      }
    } else {
      // Wide CSV format
      if (totalCol) {
        rec.total = parseNumberSafe(row[totalCol]);
      }

      if (monthCol) {
        const mm = String(Math.round(parseNumberSafe(row[monthCol]))).padStart(2, '0');
        if (Number(mm) >= 1 && Number(mm) <= 12) {
          if (!rec.meses) rec.meses = {};
          rec.meses[mm] = (rec.meses[mm] ?? 0) + parseNumberSafe(totalCol ? row[totalCol] : 1);
          hasMonths = true;
        }
      }

      // Check pre-computed monthly columns m01..m12 or jan..dez
      for (const mc of detectedMonthCols) {
        const v = parseNumberSafe(row[mc.raw]);
        if (v > 0) {
          if (!rec.meses) rec.meses = {};
          rec.meses[mc.mm] = (rec.meses[mc.mm] ?? 0) + v;
          hasMonths = true;
        }
      }

      // Sum ALL matching demographic breakdown columns for each (dim, category)
      // e.g. Outros_Locais + Aldeia_Indigena both accumulate into lococor.Outros
      for (const mapping of activeWideMappings) {
        let sum = 0;
        for (const col of mapping.cols) {
          sum += parseNumberSafe(row[col]);
        }
        if (!rec[mapping.dim]) rec[mapping.dim] = {};
        rec[mapping.dim]![mapping.category] = sum;
        dimsSet.add(mapping.dim);
      }

      // If total column missing, derive from racial or genero sum
      if (!totalCol) {
        if (rec.racial) {
          rec.total = Object.values(rec.racial).reduce((a, b) => a + b, 0);
        } else if (rec.genero) {
          rec.total = Object.values(rec.genero).reduce((a, b) => a + b, 0);
        }
      }
    }

    if (resolved.ufCode) ufsSet.add(resolved.ufCode);
    rowsValid += 1;
  }

  const years = Object.keys(byYear)
    .map(Number)
    .sort((a, b) => a - b);

  return {
    scope,
    detectedEncoding: encoding,
    detectedDelimiter: delimiter === '\t' ? 'TAB' : delimiter,
    detectedFormat: isLongFormat ? 'csv-long' : 'csv-wide',
    rowsTotal: parsed.data.length,
    rowsValid,
    years,
    ufCodes: Array.from(ufsSet).sort(),
    dimensionsFound: Array.from(dimsSet),
    hasMonths,
    hasPopulation,
    warnings: warnings.slice(0, 12),
    byYear,
    sampleRows: buildSampleRows(byYear),
  };
}

function buildSampleRows(
  byYear: Record<number, Record<string, LocalityRecord>>,
): Array<{ year: number; code: string; name: string; total: number; population?: number }> {
  const rows: Array<{ year: number; code: string; name: string; total: number; population?: number }> = [];
  for (const [yr, map] of Object.entries(byYear)) {
    for (const [code, rec] of Object.entries(map)) {
      rows.push({
        year: Number(yr),
        code,
        name: rec.name,
        total: rec.total,
        population: rec.population,
      });
      if (rows.length >= 8) return rows;
    }
  }
  return rows;
}

let cachedBuiltinPromise: Promise<BuiltinDataset | null> | null = null;

/**
 * Loads and caches all bundled full-Brazil BigQuery CSVs (1996–2023, 2024, 2025,
 * updated 1996–2024 datasets with Escolaridade/Faixa Etária, and the 2025 Escolaridade +
 * Faixa Etária supplement) directly from /public/assets/aistudio/...
 * Merges non-destructively so newer columns/values override while preserving totals,
 * population, and dimensions absent in partial supplement files.
 */
/**
 * Parses the official IBGE population backbone CSV (`ano,codigo_ibge,populacao`)
 * into a fast lookup map `popByYear[year][code6] = population`.
 */
export function parsePopulationBackboneCsv(
  text: string,
): Record<number, Record<string, number>> {
  const popByYear: Record<number, Record<string, number>> = {};
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.length === 0) return popByYear;

  const headerParts = lines[0].split(/[;,\t]/).map((h) => normalizeHeader(h));
  const yearIdx = headerParts.indexOf('ano');
  const codeIdx = headerParts.findIndex((h) => h === 'codigo_ibge' || h === 'id_municipio');
  const popIdx = headerParts.findIndex((h) => h === 'populacao' || h === 'population' || h === 'pop');
  if (yearIdx < 0 || codeIdx < 0 || popIdx < 0) return popByYear;

  const sep = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';

  for (let i = 1; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line) continue;
    const cols = line.split(sep);
    const yr = Number(cols[yearIdx]);
    if (!Number.isInteger(yr) || yr < 1990 || yr > 2100) continue;
    const digits = (cols[codeIdx] ?? '').replace(/\D/g, '');
    if (digits.length < 6) continue;
    const code6 = digits.slice(0, 6);
    if (!UF_BY_CODE[code6.slice(0, 2)]) continue;
    const pop = parseNumberSafe(cols[popIdx]);
    if (pop <= 0) continue;
    if (!popByYear[yr]) popByYear[yr] = {};
    popByYear[yr][code6] = pop;
  }

  return popByYear;
}

/**
 * Ensures every municipality-year present in the population backbone exists in `mergedByYear`
 * (injecting `total: 0` when absent from SIM CSVs) and standardizes `population` with the
 * official IBGE reference value.
 */
export function applyPopulationBackbone(
  mergedByYear: Record<number, Record<string, LocalityRecord>>,
  popByYear: Record<number, Record<string, number>>,
): void {
  for (const yrStr of Object.keys(mergedByYear)) {
    const yr = Number(yrStr);
    const popMap = popByYear[yr];
    if (!popMap) continue;
    const dstYear = mergedByYear[yr];
    for (const [code6, pop] of Object.entries(popMap)) {
      const existing = dstYear[code6];
      if (existing) {
        existing.population = pop;
      } else {
        dstYear[code6] = {
          name: code6,
          total: 0,
          population: pop,
        };
      }
    }
  }
}

export function loadBuiltinCsvDataset(): Promise<BuiltinDataset | null> {
  if (cachedBuiltinPromise) return cachedBuiltinPromise;
  cachedBuiltinPromise = (async () => {
    try {
      const [fetched, popRes] = await Promise.all([
        Promise.all(
          BUILTIN_CSV_URLS.map(async (entry) => {
            try {
              const res = await fetch(entry.url);
              if (!res.ok) {
                console.warn(`CSV integrado não encontrado (${res.status}): ${entry.url}`);
                return null;
              }
              const text = await res.text();
              if (!text.trim()) return null;
              return { fileName: entry.fileName, text };
            } catch (fetchErr) {
              console.warn(`Erro ao baixar CSV integrado (${entry.url}):`, fetchErr);
              return null;
            }
          }),
        ),
        fetch(POPULATION_BACKBONE_URL)
          .then(async (res) => {
            if (!res.ok) {
              console.warn(`Espinha populacional não encontrada (${res.status}): ${POPULATION_BACKBONE_URL}`);
              return null;
            }
            const text = await res.text();
            return text.trim() ? parsePopulationBackboneCsv(text) : null;
          })
          .catch((fetchErr) => {
            console.warn(`Erro ao baixar espinha populacional (${POPULATION_BACKBONE_URL}):`, fetchErr);
            return null;
          }),
      ]);

      const mergedByYear: Record<number, Record<string, LocalityRecord>> = {};
      const dimsSet = new Set<BreakdownDimensionKey>();
      let hasMonths = false;
      let anyLoaded = false;

      for (const item of fetched) {
        if (!item) continue;
        const parsed = parseDatasetText(
          item.text.replace(/^\uFEFF/, ''),
          item.fileName,
          'UTF-8',
          'brasil_completo',
        );
        if (parsed.rowsValid === 0) continue;
        anyLoaded = true;

        for (const [yrStr, munMap] of Object.entries(parsed.byYear)) {
          const yr = Number(yrStr);
          if (!Number.isInteger(yr)) continue;
          if (!mergedByYear[yr]) mergedByYear[yr] = {};
          const dstYear = mergedByYear[yr];
          for (const [code6, incoming] of Object.entries(munMap)) {
            const prev = dstYear[code6];
            if (!prev) {
              dstYear[code6] = incoming;
              continue;
            }
            // Non-destructive merge: preserve total, name, dimensions, quality indicators, and population absent in partial supplement CSVs
            const mergedRec: LocalityRecord = {
              ...prev,
              name: incoming.name && incoming.name !== code6 ? incoming.name : prev.name,
              total: incoming.total > 0 ? incoming.total : prev.total,
              population: incoming.population ?? prev.population,
              obitosComLacuna:
                incoming.obitosComLacuna !== undefined
                  ? incoming.obitosComLacuna
                  : prev.obitosComLacuna,
              lacunaDenom:
                incoming.lacunaDenom !== undefined ? incoming.lacunaDenom : prev.lacunaDenom,
              intencaoIndeterminada:
                incoming.intencaoIndeterminada !== undefined
                  ? incoming.intencaoIndeterminada
                  : prev.intencaoIndeterminada,
              intencaoDenom:
                incoming.intencaoDenom !== undefined ? incoming.intencaoDenom : prev.intencaoDenom,
            };
            for (const dimKey of DIM_KEYS_FOR_ROLLUP) {
              if (incoming[dimKey]) {
                mergedRec[dimKey] = incoming[dimKey];
              } else if (prev[dimKey]) {
                mergedRec[dimKey] = prev[dimKey];
              }
            }
            dstYear[code6] = mergedRec;
          }
        }

        for (const d of parsed.dimensionsFound) dimsSet.add(d);
        if (parsed.hasMonths) hasMonths = true;
      }

      if (!anyLoaded) return null;

      // Apply official IBGE population backbone as the universal municipality-year denominator
      if (popRes) {
        applyPopulationBackbone(mergedByYear, popRes);
      }

      let rowsValid = 0;
      for (const munMap of Object.values(mergedByYear)) {
        rowsValid += Object.keys(munMap).length;
      }

      const years = Object.keys(mergedByYear)
        .map(Number)
        .filter((y) => Number.isInteger(y))
        .sort((a, b) => a - b);

      const brasilData = rollupMunicipalToBrasil(mergedByYear);
      const ufDataByCode = splitMunicipalByUf(mergedByYear);

      const availableUfs: BuiltinDataset['availableUfs'] = {};
      for (const [ufCode, byYr] of Object.entries(ufDataByCode)) {
        const ufInfo = UF_BY_CODE[ufCode];
        if (!ufInfo) continue;
        const yrs = Object.keys(byYr).map(Number).sort((a, b) => a - b);
        const munSet = new Set<string>();
        for (const yrObj of Object.values(byYr)) {
          for (const code6 of Object.keys(yrObj)) munSet.add(code6);
        }
        availableUfs[ufCode] = {
          sigla: ufInfo.sigla,
          name: ufInfo.name,
          years: yrs,
          municipalCount: munSet.size,
          updatedAt: 'Base integrada (CSV)',
        };
      }

      const availableDimensions: BuiltinDataset['availableDimensions'] = {};
      for (const d of dimsSet) {
        availableDimensions[d] = true;
      }
      if (hasMonths) {
        availableDimensions.meses = true;
      }

      return {
        brasilData,
        ufDataByCode,
        years,
        availableUfs,
        availableDimensions,
        rowsValid,
      };
    } catch (err) {
      console.error('Falha ao carregar CSVs integrados do Brasil:', err);
      return null;
    }
  })();
  return cachedBuiltinPromise;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob(['\uFEFF' + content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const CSV_TEMPLATE_BRASIL = `ano;codigo_ibge;nome;populacao;total;Obitos_Com_Lacuna;Intencao_Indeterminada;Feminino;Masculino;Branca;Preta;Parda;Amarela;Indígena;Nulo;Solteiro;Casado;Viúvo;Separado;Uniao_Consensual;Domicilio;Hospital;Via_Publica;Outro_Estab_Saude;Outros_Locais;Aldeia_Indigena;Esc_Nenhuma;Esc_1_a_3;Esc_4_a_7;Esc_8_a_11;Esc_12_mais;Esc_Nulo;Faixa_01_04;Faixa_05_09;Faixa_10_14;Faixa_15_19;Faixa_20_29;Faixa_30_39;Faixa_40_49;Faixa_50_59;Faixa_60_69;Faixa_70_79;Faixa_80_mais;m01;m02;m03;m04;m05;m06;m07;m08;m09;m10;m11;m12
2024;33;Rio de Janeiro;16054524;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0
2024;35;São Paulo;44411238;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0`;

export const CSV_TEMPLATE_MUNICIPIOS = `ano;codigo_ibge;nome;populacao;total;Obitos_Com_Lacuna;Intencao_Indeterminada;Feminino;Masculino;Branca;Preta;Parda;Amarela;Indígena;Nulo;Esc_Nenhuma;Esc_1_a_3;Esc_4_a_7;Esc_8_a_11;Esc_12_mais;Esc_Nulo;Faixa_01_04;Faixa_05_09;Faixa_10_14;Faixa_15_19;Faixa_20_29;Faixa_30_39;Faixa_40_49;Faixa_50_59;Faixa_60_69;Faixa_70_79;Faixa_80_mais;m01;m02;m03;m04;m05;m06;m07;m08;m09;m10;m11;m12
2024;330455;Rio de Janeiro;6211223;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0
2024;330330;Niterói;481749;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0;0`;

export const BIGQUERY_SQL_SNIPPET = `-- Consulta completa para o Google BigQuery (Base dos Dados)
-- Modelo com espinha populacional (todos os 5.570 municípios IBGE/ano como universo)
-- Inclui lesões autoprovocadas (X60–X84), Obitos_Com_Lacuna e Intencao_Indeterminada (Y10–Y34)
WITH sim_x AS (
  SELECT
    ano,
    SUBSTR(CAST(id_municipio_residencia AS STRING), 1, 6) AS codigo_ibge,
    COUNT(*) AS total,
    COUNTIF(
      raca_cor IS NULL OR TRIM(raca_cor) = '' OR
      estado_civil IS NULL OR TRIM(estado_civil) = '' OR
      local_ocorrencia IS NULL OR TRIM(local_ocorrencia) = '' OR
      escolaridade IS NULL OR TRIM(escolaridade) = ''
    ) AS Obitos_Com_Lacuna,
    COUNTIF(sexo = 'feminino') AS Feminino,
    COUNTIF(sexo = 'masculino') AS Masculino,
    COUNTIF(raca_cor = 'branca') AS Branca,
    COUNTIF(raca_cor = 'preta') AS Preta,
    COUNTIF(raca_cor = 'parda') AS Parda,
    COUNTIF(raca_cor = 'amarela') AS Amarela,
    COUNTIF(raca_cor = 'indigena') AS Indigena,
    COUNTIF(raca_cor IS NULL OR TRIM(raca_cor) = '') AS Nulo,
    COUNTIF(estado_civil = 'solteiro') AS Solteiro,
    COUNTIF(estado_civil = 'casado') AS Casado,
    COUNTIF(estado_civil = 'viuvo') AS Viuvo,
    COUNTIF(estado_civil = 'separado judicialmente/divorciado') AS Separado,
    COUNTIF(estado_civil = 'uniao consensual') AS Uniao_Consensual,
    COUNTIF(local_ocorrencia = 'domicilio') AS Domicilio,
    COUNTIF(local_ocorrencia = 'hospital') AS Hospital,
    COUNTIF(local_ocorrencia = 'via publica') AS Via_Publica,
    COUNTIF(local_ocorrencia = 'outro estabelecimento de saude') AS Outro_Estab_Saude,
    COUNTIF(local_ocorrencia = 'outros') AS Outros_Locais,
    COUNTIF(local_ocorrencia = 'aldeia indigena') AS Aldeia_Indigena,
    COUNTIF(escolaridade = 'nenhuma') AS Esc_Nenhuma,
    COUNTIF(escolaridade = '1 a 3 anos') AS Esc_1_a_3,
    COUNTIF(escolaridade = '4 a 7 anos') AS Esc_4_a_7,
    COUNTIF(escolaridade = '8 a 11 anos') AS Esc_8_a_11,
    COUNTIF(escolaridade = '12 anos ou mais') AS Esc_12_mais,
    COUNTIF(escolaridade IS NULL OR TRIM(escolaridade) = '') AS Esc_Nulo,
    COUNTIF(idade BETWEEN 1 AND 4) AS Faixa_01_04,
    COUNTIF(idade BETWEEN 5 AND 9) AS Faixa_05_09,
    COUNTIF(idade BETWEEN 10 AND 14) AS Faixa_10_14,
    COUNTIF(idade BETWEEN 15 AND 19) AS Faixa_15_19,
    COUNTIF(idade BETWEEN 20 AND 29) AS Faixa_20_29,
    COUNTIF(idade BETWEEN 30 AND 39) AS Faixa_30_39,
    COUNTIF(idade BETWEEN 40 AND 49) AS Faixa_40_49,
    COUNTIF(idade BETWEEN 50 AND 59) AS Faixa_50_59,
    COUNTIF(idade BETWEEN 60 AND 69) AS Faixa_60_69,
    COUNTIF(idade BETWEEN 70 AND 79) AS Faixa_70_79,
    COUNTIF(idade >= 80) AS Faixa_80_mais,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 1) AS m01,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 2) AS m02,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 3) AS m03,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 4) AS m04,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 5) AS m05,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 6) AS m06,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 7) AS m07,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 8) AS m08,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 9) AS m09,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 10) AS m10,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 11) AS m11,
    COUNTIF(EXTRACT(MONTH FROM data_obito) = 12) AS m12
  FROM \`basedosdados.br_ms_sim.microdados\`
  WHERE causa_basica >= 'X60'
    AND causa_basica < 'X85'
    AND ano >= 1996
  GROUP BY ano, codigo_ibge
),
sim_y AS (
  SELECT
    ano,
    SUBSTR(CAST(id_municipio_residencia AS STRING), 1, 6) AS codigo_ibge,
    COUNT(*) AS Intencao_Indeterminada
  FROM \`basedosdados.br_ms_sim.microdados\`
  WHERE causa_basica >= 'Y10'
    AND causa_basica < 'Y35'
    AND ano >= 1996
  GROUP BY ano, codigo_ibge
)
SELECT
  pop.ano,
  SUBSTR(CAST(pop.id_municipio AS STRING), 1, 6) AS codigo_ibge,
  pop.populacao,
  COALESCE(x.total, 0) AS total,
  COALESCE(x.Obitos_Com_Lacuna, 0) AS Obitos_Com_Lacuna,
  COALESCE(y.Intencao_Indeterminada, 0) AS Intencao_Indeterminada,
  COALESCE(x.Feminino, 0) AS Feminino,
  COALESCE(x.Masculino, 0) AS Masculino,
  COALESCE(x.Branca, 0) AS Branca,
  COALESCE(x.Preta, 0) AS Preta,
  COALESCE(x.Parda, 0) AS Parda,
  COALESCE(x.Amarela, 0) AS Amarela,
  COALESCE(x.Indigena, 0) AS Indigena,
  COALESCE(x.Nulo, 0) AS Nulo,
  COALESCE(x.Solteiro, 0) AS Solteiro,
  COALESCE(x.Casado, 0) AS Casado,
  COALESCE(x.Viuvo, 0) AS Viuvo,
  COALESCE(x.Separado, 0) AS Separado,
  COALESCE(x.Uniao_Consensual, 0) AS Uniao_Consensual,
  COALESCE(x.Domicilio, 0) AS Domicilio,
  COALESCE(x.Hospital, 0) AS Hospital,
  COALESCE(x.Via_Publica, 0) AS Via_Publica,
  COALESCE(x.Outro_Estab_Saude, 0) AS Outro_Estab_Saude,
  COALESCE(x.Outros_Locais, 0) AS Outros_Locais,
  COALESCE(x.Aldeia_Indigena, 0) AS Aldeia_Indigena,
  COALESCE(x.Esc_Nenhuma, 0) AS Esc_Nenhuma,
  COALESCE(x.Esc_1_a_3, 0) AS Esc_1_a_3,
  COALESCE(x.Esc_4_a_7, 0) AS Esc_4_a_7,
  COALESCE(x.Esc_8_a_11, 0) AS Esc_8_a_11,
  COALESCE(x.Esc_12_mais, 0) AS Esc_12_mais,
  COALESCE(x.Esc_Nulo, 0) AS Esc_Nulo,
  COALESCE(x.Faixa_01_04, 0) AS Faixa_01_04,
  COALESCE(x.Faixa_05_09, 0) AS Faixa_05_09,
  COALESCE(x.Faixa_10_14, 0) AS Faixa_10_14,
  COALESCE(x.Faixa_15_19, 0) AS Faixa_15_19,
  COALESCE(x.Faixa_20_29, 0) AS Faixa_20_29,
  COALESCE(x.Faixa_30_39, 0) AS Faixa_30_39,
  COALESCE(x.Faixa_40_49, 0) AS Faixa_40_49,
  COALESCE(x.Faixa_50_59, 0) AS Faixa_50_59,
  COALESCE(x.Faixa_60_69, 0) AS Faixa_60_69,
  COALESCE(x.Faixa_70_79, 0) AS Faixa_70_79,
  COALESCE(x.Faixa_80_mais, 0) AS Faixa_80_mais,
  COALESCE(x.m01, 0) AS m01,
  COALESCE(x.m02, 0) AS m02,
  COALESCE(x.m03, 0) AS m03,
  COALESCE(x.m04, 0) AS m04,
  COALESCE(x.m05, 0) AS m05,
  COALESCE(x.m06, 0) AS m06,
  COALESCE(x.m07, 0) AS m07,
  COALESCE(x.m08, 0) AS m08,
  COALESCE(x.m09, 0) AS m09,
  COALESCE(x.m10, 0) AS m10,
  COALESCE(x.m11, 0) AS m11,
  COALESCE(x.m12, 0) AS m12
FROM \`basedosdados.br_ibge_populacao.municipio\` AS pop
LEFT JOIN sim_x AS x
  ON pop.ano = x.ano
 AND SUBSTR(CAST(pop.id_municipio AS STRING), 1, 6) = x.codigo_ibge
LEFT JOIN sim_y AS y
  ON pop.ano = y.ano
 AND SUBSTR(CAST(pop.id_municipio AS STRING), 1, 6) = y.codigo_ibge
WHERE pop.ano >= 1996
ORDER BY pop.ano, codigo_ibge;`;

export const PYTHON_PYSUS_SNIPPET = `# Script Python (pip install pysus pandas)
# Agrega microdados do SIM/DATASUS por 6 dígitos IBGE prontos para upload no Painel Admin
from pysus.online_data import SIM
import pandas as pd

def gerar_csv_uf(uf='RJ', ano=2022):
    arquivos = SIM.download(states=uf, years=ano, groups='DO')
    df = arquivos.to_dataframe()
    df = df[df['CAUSABAS'].str[:3].between('X60', 'X84')].copy()
    df['codigo_ibge'] = df['CODMUNRES'].astype(str).str[:6]
    df['ano'] = ano

    resumo = df.groupby(['ano', 'codigo_ibge']).agg(
        total=('CAUSABAS', 'count'),
        Feminino=('SEXO', lambda s: (s == '2').sum()),
        Masculino=('SEXO', lambda s: (s == '1').sum()),
        Branca=('RACACOR', lambda s: (s == '1').sum()),
        Preta=('RACACOR', lambda s: (s == '2').sum()),
        Parda=('RACACOR', lambda s: (s == '4').sum()),
        Amarela=('RACACOR', lambda s: (s == '3').sum()),
        Indigena=('RACACOR', lambda s: (s == '5').sum()),
        Nulo=('RACACOR', lambda s: (~s.isin(['1','2','3','4','5'])).sum()),
    ).reset_index()

    saida = f'sim_{uf}_{ano}.csv'
    resumo.to_csv(saida, sep=';', index=False, encoding='utf-8')
    print(f'Gerado: {saida} ({len(resumo)} municípios)')

gerar_csv_uf('RJ', 2022)`;

import fs from 'node:fs';
import path from 'node:path';
import Papa from 'papaparse';

const ROOT = process.cwd();
const ASSETS_DIR = path.join(ROOT, 'data-raw');
const OUT_DIR = path.join(ROOT, 'public', 'data');
const OUT_UF_DIR = path.join(OUT_DIR, 'uf');

const BUILTIN_FILES = [
  'bq-results-20261222-195008-1797969017851_fc5c5235.csv',
  'bq-results-20261222-211854-1797974345464_26708653.csv',
  'bq-results-20261222-214317-1797975806604_fcc194fa.csv',
  'bq-results-20261222-233948-1797983359708_c90f5998.csv',
  'bq-results-20261223-000712-1797984442811_5f6cda7b.csv',
  'bq-results-20261223-004327-1797986616357_67502a13.csv',
  'ponto_cego_novas_colunas_1996_2025_a5c4cdb3.csv',
];

const POPULATION_FILE = 'populacao_municipios_1996_2025.csv';

const UF_BY_CODE = {
  '11': { sigla: 'RO', name: 'Rondônia' },
  '12': { sigla: 'AC', name: 'Acre' },
  '13': { sigla: 'AM', name: 'Amazonas' },
  '14': { sigla: 'RR', name: 'Roraima' },
  '15': { sigla: 'PA', name: 'Pará' },
  '16': { sigla: 'AP', name: 'Amapá' },
  '17': { sigla: 'TO', name: 'Tocantins' },
  '21': { sigla: 'MA', name: 'Maranhão' },
  '22': { sigla: 'PI', name: 'Piauí' },
  '23': { sigla: 'CE', name: 'Ceará' },
  '24': { sigla: 'RN', name: 'Rio Grande do Norte' },
  '25': { sigla: 'PB', name: 'Paraíba' },
  '26': { sigla: 'PE', name: 'Pernambuco' },
  '27': { sigla: 'AL', name: 'Alagoas' },
  '28': { sigla: 'SE', name: 'Sergipe' },
  '29': { sigla: 'BA', name: 'Bahia' },
  '31': { sigla: 'MG', name: 'Minas Gerais' },
  '32': { sigla: 'ES', name: 'Espírito Santo' },
  '33': { sigla: 'RJ', name: 'Rio de Janeiro' },
  '35': { sigla: 'SP', name: 'São Paulo' },
  '41': { sigla: 'PR', name: 'Paraná' },
  '42': { sigla: 'SC', name: 'Santa Catarina' },
  '43': { sigla: 'RS', name: 'Rio Grande do Sul' },
  '50': { sigla: 'MS', name: 'Mato Grosso do Sul' },
  '51': { sigla: 'MT', name: 'Mato Grosso' },
  '52': { sigla: 'GO', name: 'Goiás' },
  '53': { sigla: 'DF', name: 'Distrito Federal' },
};

const DIM_KEYS = [
  'genero', 'faixaEtaria', 'racial', 'estciv', 'esc2010',
  'lococor', 'meses', 'renda', 'moradia', 'identidadeGenero', 'antecedentes',
];

const WIDE_DIMENSION_MAP = [
  { dim: 'genero', category: 'Feminino', aliases: ['feminino', 'sexo_feminino', 'gen_feminino', 'fem', 'f'] },
  { dim: 'genero', category: 'Masculino', aliases: ['masculino', 'sexo_masculino', 'gen_masculino', 'masc', 'm'] },
  { dim: 'racial', category: 'Branca', aliases: ['branca', 'raca_branca', 'cor_branca'] },
  { dim: 'racial', category: 'Preta', aliases: ['preta', 'raca_preta', 'cor_preta'] },
  { dim: 'racial', category: 'Parda', aliases: ['parda', 'raca_parda', 'cor_parda'] },
  { dim: 'racial', category: 'Amarela', aliases: ['amarela', 'raca_amarela', 'cor_amarela'] },
  { dim: 'racial', category: 'Indígena', aliases: ['indigena', 'raca_indigena', 'ind_gena'] },
  { dim: 'racial', category: 'Ignorado', aliases: ['nulo', 'ignorado', 'branco_ignorado', 'raca_ignorada', 'sem_informacao'] },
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
  { dim: 'estciv', category: 'Solteiro', aliases: ['solteiro', 'estciv_solteiro'] },
  { dim: 'estciv', category: 'Casado', aliases: ['casado', 'estciv_casado'] },
  { dim: 'estciv', category: 'Viúvo', aliases: ['viuvo', 'estciv_viuvo'] },
  { dim: 'estciv', category: 'Separado', aliases: ['separado', 'divorciado', 'estciv_separado'] },
  { dim: 'estciv', category: 'União Estável', aliases: ['uniao_estavel', 'uniao_consensual', 'estciv_uniao'] },
  { dim: 'estciv', category: 'Ignorado', aliases: ['estciv_ignorado'] },
  { dim: 'esc2010', category: 'Sem Escolaridade', aliases: ['esc_nenhuma', 'sem_escolaridade', 'nenhuma', 'esc_0'] },
  { dim: 'esc2010', category: 'Fundamental I', aliases: ['esc_1_a_3', 'fundamental_1', 'fundamental_i', 'esc_fund1'] },
  { dim: 'esc2010', category: 'Fundamental II', aliases: ['esc_4_a_7', 'fundamental_2', 'fundamental_ii', 'esc_fund2'] },
  { dim: 'esc2010', category: 'Médio', aliases: ['esc_8_a_11', 'medio', 'ensino_medio', 'esc_medio'] },
  { dim: 'esc2010', category: 'Superior', aliases: ['esc_12_mais', 'superior', 'ensino_superior', 'esc_superior'] },
  { dim: 'esc2010', category: 'Ignorado', aliases: ['esc_nulo', 'esc_ignorado', 'escolaridade_ignorada'] },
  { dim: 'lococor', category: 'Domicílio', aliases: ['domicilio', 'loc_domicilio'] },
  { dim: 'lococor', category: 'Hospital', aliases: ['hospital', 'loc_hospital'] },
  { dim: 'lococor', category: 'Estab. Saúde', aliases: ['estab_saude', 'loc_estab_saude', 'outro_estabelecimento_de_saude', 'outro_estab_saude'] },
  { dim: 'lococor', category: 'Via Pública', aliases: ['via_publica', 'loc_via_publica'] },
  { dim: 'lococor', category: 'Outros', aliases: ['outros', 'outros_locais', 'loc_outros', 'aldeia_indigena'] },
  { dim: 'lococor', category: 'Ignorado', aliases: ['loc_ignorado'] },
];

function normalizeHeader(h) {
  return String(h)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_');
}

function parseNumberSafe(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const s = String(val).trim().replace(/\s+/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function parseCsvFile(filePath) {
  const text = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  const parsed = Papa.parse(text, {
    header: true,
    skipEmptyLines: true,
    delimitersToGuess: [';', ',', '\t', '|'],
  });

  const normFields = (parsed.meta.fields || []).map((f) => ({ raw: f, norm: normalizeHeader(f) }));
  const findCol = (aliases) => aliases.map((a) => normFields.find((f) => f.norm === a)?.raw).find(Boolean);
  const findAllCols = (aliases) => normFields.filter((f) => aliases.includes(f.norm)).map((f) => f.raw);

  const monthNames = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
  const monthCols = [];
  for (const f of normFields) {
    const mIdx = monthNames.indexOf(f.norm);
    const mmMatch = f.norm.match(/^m(?:es)?_?(0?[1-9]|1[0-2])$/);
    if (mIdx >= 0 || mmMatch) {
      const mm = mIdx >= 0 ? String(mIdx + 1).padStart(2, '0') : String(Number(mmMatch[1])).padStart(2, '0');
      monthCols.push({ raw: f.raw, mm });
    }
  }

  const activeWide = WIDE_DIMENSION_MAP.map((m) => ({ ...m, cols: findAllCols(m.aliases) })).filter((m) => m.cols.length > 0);
  const codeCol = findCol(['codigo_ibge', 'cod_ibge', 'id_municipio', 'codmunres', 'codmun', 'codigo']);
  const nameCol = findCol(['nome', 'name', 'municipio', 'estado', 'localidade', 'nome_municipio']);
  const yearCol = findCol(['ano', 'year', 'nu_ano']);
  const totalCol = findCol(['total', 'obitos', 'todos', 'registros', 'count', 'valor', 'quantidade']);
  const popCol = findCol(['populacao', 'population', 'pop', 'pop_estimada', 'habitantes']);
  const lacunaCol = findCol(['obitos_com_lacuna', 'obito_com_lacuna', 'com_lacuna', 'lacuna_total']);
  const indetCol = findCol(['intencao_indeterminada', 'intencao_indet', 'y10_y34', 'obitos_y10_y34']);

  const byYear = {};
  const dimsFound = new Set();
  let hasMonths = false;

  for (const row of parsed.data) {
    const digits = String(row[codeCol] ?? '').replace(/\D/g, '');
    if (digits.length < 6) continue;
    const code6 = digits.slice(0, 6);
    if (!UF_BY_CODE[code6.slice(0, 2)]) continue;

    const yr = yearCol ? Math.round(parseNumberSafe(row[yearCol])) : 2022;
    if (!yr || yr < 1990 || yr > 2100) continue;

    if (!byYear[yr]) byYear[yr] = {};
    if (!byYear[yr][code6]) {
      byYear[yr][code6] = { name: (nameCol ? String(row[nameCol] ?? '').trim() : '') || code6, total: 0 };
    }
    const rec = byYear[yr][code6];
    const nameFromRow = nameCol ? String(row[nameCol] ?? '').trim() : '';
    if (nameFromRow) rec.name = nameFromRow;

    if (popCol) {
      const pop = parseNumberSafe(row[popCol]);
      if (pop > 0) rec.population = pop;
    }
    if (lacunaCol && String(row[lacunaCol] ?? '').trim() !== '') {
      rec.obitosComLacuna = parseNumberSafe(row[lacunaCol]);
    }
    if (indetCol && String(row[indetCol] ?? '').trim() !== '') {
      rec.intencaoIndeterminada = parseNumberSafe(row[indetCol]);
    }
    if (totalCol) rec.total = parseNumberSafe(row[totalCol]);

    for (const mc of monthCols) {
      const v = parseNumberSafe(row[mc.raw]);
      if (v > 0) {
        if (!rec.meses) rec.meses = {};
        rec.meses[mc.mm] = (rec.meses[mc.mm] || 0) + v;
        hasMonths = true;
      }
    }

    for (const m of activeWide) {
      let sum = 0;
      for (const col of m.cols) sum += parseNumberSafe(row[col]);
      if (sum > 0) {
        if (!rec[m.dim]) rec[m.dim] = {};
        rec[m.dim][m.category] = sum;
      }
      dimsFound.add(m.dim);
    }

    if (!totalCol) {
      if (rec.racial) rec.total = Object.values(rec.racial).reduce((a, b) => a + b, 0);
      else if (rec.genero) rec.total = Object.values(rec.genero).reduce((a, b) => a + b, 0);
    }
  }

  return { byYear, dimsFound, hasMonths };
}

function parsePopulationBackbone(filePath) {
  const text = fs.readFileSync(filePath, 'utf-8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/);
  const popByYear = {};
  if (!lines.length) return popByYear;

  const headerParts = lines[0].split(/[;,\t]/).map(normalizeHeader);
  const yearIdx = headerParts.indexOf('ano');
  const codeIdx = headerParts.findIndex((h) => h === 'codigo_ibge' || h === 'id_municipio');
  const popIdx = headerParts.findIndex((h) => h === 'populacao' || h === 'population' || h === 'pop');
  const sep = lines[0].includes(';') ? ';' : lines[0].includes('\t') ? '\t' : ',';

  for (let i = 1; i < lines.length; i += 1) {
    if (!lines[i]) continue;
    const cols = lines[i].split(sep);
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

// 1. Mesclar os 7 CSVs
const mergedByYear = {};
const dimsSet = new Set();
let hasMonths = false;

for (const fileName of BUILTIN_FILES) {
  const fullPath = path.join(ASSETS_DIR, fileName);
  if (!fs.existsSync(fullPath)) {
    console.warn(`Aviso: arquivo não encontrado: ${fileName}`);
    continue;
  }
  console.log(`Lendo ${fileName}...`);
  const parsed = parseCsvFile(fullPath);
  for (const d of parsed.dimsFound) dimsSet.add(d);
  if (parsed.hasMonths) hasMonths = true;

  for (const [yrStr, munMap] of Object.entries(parsed.byYear)) {
    const yr = Number(yrStr);
    if (!mergedByYear[yr]) mergedByYear[yr] = {};
    const dstYear = mergedByYear[yr];
    for (const [code6, incoming] of Object.entries(munMap)) {
      const prev = dstYear[code6];
      if (!prev) {
        dstYear[code6] = incoming;
        continue;
      }
      const mergedRec = {
        ...prev,
        name: incoming.name && incoming.name !== code6 ? incoming.name : prev.name,
        total: incoming.total > 0 ? incoming.total : prev.total,
        population: incoming.population ?? prev.population,
        obitosComLacuna: incoming.obitosComLacuna !== undefined ? incoming.obitosComLacuna : prev.obitosComLacuna,
        intencaoIndeterminada: incoming.intencaoIndeterminada !== undefined ? incoming.intencaoIndeterminada : prev.intencaoIndeterminada,
      };
      for (const dimKey of DIM_KEYS) {
        if (incoming[dimKey]) mergedRec[dimKey] = incoming[dimKey];
        else if (prev[dimKey]) mergedRec[dimKey] = prev[dimKey];
      }
      dstYear[code6] = mergedRec;
    }
  }
}

// 2. Aplicar espinha populacional IBGE
const popPath = path.join(ASSETS_DIR, POPULATION_FILE);
if (fs.existsSync(popPath)) {
  console.log(`Aplicando espinha populacional (${POPULATION_FILE})...`);
  const popByYear = parsePopulationBackbone(popPath);
  for (const yrStr of Object.keys(mergedByYear)) {
    const yr = Number(yrStr);
    const popMap = popByYear[yr];
    if (!popMap) continue;
    const dstYear = mergedByYear[yr];
    for (const [code6, pop] of Object.entries(popMap)) {
      if (dstYear[code6]) dstYear[code6].population = pop;
      else dstYear[code6] = { name: code6, total: 0, population: pop };
    }
  }
}

// 3. Agrupar Brasil e separar por UF
const brasilData = {};
const ufDataByCode = {};
let rowsValid = 0;

for (const [yrStr, munMap] of Object.entries(mergedByYear)) {
  const yr = Number(yrStr);
  const statesMap = {};
  for (const [code6, mun] of Object.entries(munMap)) {
    rowsValid += 1;
    const ufCode = code6.slice(0, 2);
    const ufInfo = UF_BY_CODE[ufCode];
    if (!ufInfo) continue;

    if (!ufDataByCode[ufCode]) ufDataByCode[ufCode] = {};
    if (!ufDataByCode[ufCode][yr]) ufDataByCode[ufCode][yr] = {};
    const { name: munName, ...munRest } = mun;
    ufDataByCode[ufCode][yr][code6] =
      munName && munName !== code6 ? mun : munRest;

    if (!statesMap[ufCode]) statesMap[ufCode] = { name: ufInfo.name, total: 0, population: 0 };
    const st = statesMap[ufCode];
    st.total += mun.total || 0;
    if (mun.population > 0) st.population += mun.population;
    if (mun.obitosComLacuna !== undefined) {
      st.obitosComLacuna = (st.obitosComLacuna ?? 0) + mun.obitosComLacuna;
      st.lacunaDenom = (st.lacunaDenom ?? 0) + (mun.total ?? 0);
    }
    if (mun.intencaoIndeterminada !== undefined) {
      st.intencaoIndeterminada = (st.intencaoIndeterminada ?? 0) + mun.intencaoIndeterminada;
      st.intencaoDenom = (st.intencaoDenom ?? 0) + (mun.total ?? 0);
    }
    for (const dimKey of DIM_KEYS) {
      const src = mun[dimKey];
      if (!src) continue;
      if (!st[dimKey]) st[dimKey] = {};
      for (const [cat, val] of Object.entries(src)) {
        if (val) st[dimKey][cat] = (st[dimKey][cat] || 0) + val;
      }
    }
  }
  for (const st of Object.values(statesMap)) {
    if (!st.population || st.population <= 0) delete st.population;
  }
  brasilData[yr] = statesMap;
}

const years = Object.keys(mergedByYear).map(Number).sort((a, b) => a - b);
const availableUfs = {};
for (const [ufCode, byYr] of Object.entries(ufDataByCode)) {
  const ufInfo = UF_BY_CODE[ufCode];
  const yrs = Object.keys(byYr).map(Number).sort((a, b) => a - b);
  const munSet = new Set();
  for (const yrObj of Object.values(byYr)) {
    for (const code6 of Object.keys(yrObj)) munSet.add(code6);
  }
  availableUfs[ufCode] = {
    sigla: ufInfo.sigla,
    name: ufInfo.name,
    years: yrs,
    municipalCount: munSet.size,
    updatedAt: 'Base otimizada (JSON)',
  };
}

const availableDimensions = {};
for (const d of dimsSet) availableDimensions[d] = true;
if (hasMonths) availableDimensions.meses = true;

// 4. Salvar arquivos otimizados
fs.mkdirSync(OUT_UF_DIR, { recursive: true });

const brasilOutPath = path.join(OUT_DIR, 'brasil.json');
fs.writeFileSync(
  brasilOutPath,
  JSON.stringify({ brasilData, years, availableUfs, availableDimensions, rowsValid }),
);

let totalUfBytes = 0;
for (const [ufCode, byYr] of Object.entries(ufDataByCode)) {
  const ufPath = path.join(OUT_UF_DIR, `${ufCode}.json`);
  const json = JSON.stringify(byYr);
  fs.writeFileSync(ufPath, json);
  totalUfBytes += Buffer.byteLength(json);
}

const brKB = (fs.statSync(brasilOutPath).size / 1024).toFixed(1);
const ufMB = (totalUfBytes / (1024 * 1024)).toFixed(2);
console.log(`\nConcluído!`);
console.log(`- public/data/brasil.json: ${brKB} KB (${years[0]}–${years[years.length - 1]})`);
console.log(`- public/data/uf/*.json: ${Object.keys(ufDataByCode).length} estados (${ufMB} MB total, carregados sob demanda)`);
console.log(`- Registros município-ano processados: ${rowsValid}`);
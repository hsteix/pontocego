import {
  ComparatorItem,
  ESTCIV_OPTIONS,
  ESC2010_OPTIONS,
  FAIXA_ETARIA_OPTIONS,
  FilterState,
  GENERO_OPTIONS,
  LOCOCOR_OPTIONS,
  MetricMode,
  PeriodWindow,
  POP_SIZE_OPTIONS,
  PopSizeBracket,
  RACIAL_OPTIONS,
  ScaleMode,
  UF_BY_CODE,
  UF_BY_SIGLA,
} from '../types/data';

export type UrlTabKey =
  | 'mapa'
  | 'perfil'
  | 'sazonalidade'
  | 'ranking'
  | 'comparador'
  | 'determinantes'
  | 'metodologia';

const VALID_TABS = new Set<string>([
  'mapa',
  'perfil',
  'sazonalidade',
  'ranking',
  'comparador',
  'determinantes',
  'metodologia',
]);

export interface ParsedUrlState {
  tab?: UrlTabKey;
  year?: number;
  periodWindow?: PeriodWindow;
  scaleMode?: ScaleMode;
  metricMode?: MetricMode;
  popSize?: Exclude<PopSizeBracket, 'Todas'>[];
  ufCode?: string;
  munCode?: string;
  openSubdivisions?: boolean;
  filters?: FilterState;
  pinned?: ComparatorItem[];
}

function norm(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function matchOption(
  raw: string | null,
  options: Array<{ value: string; label: string }>,
): string | undefined {
  if (!raw) return undefined;
  const n = norm(raw);
  const hit = options.find((o) => norm(o.value) === n || norm(o.label) === n);
  return hit?.value;
}

/**
 * Parses shareable URL query parameters into dashboard state.
 * Supports friendly PT-BR params like:
 * ?ano=2024&media=5a&escala=quantis&dim=feminino&porte=20k_100k&uf=SP&mun=355030
 */
export function parseDashboardUrl(search: string): ParsedUrlState {
  const params = new URLSearchParams(search);
  const out: ParsedUrlState = {};

  const abaRaw = params.get('aba');
  if (abaRaw) {
    const a = norm(abaRaw);
    if (VALID_TABS.has(a)) out.tab = a as UrlTabKey;
  }

  const anoRaw = params.get('ano');
  if (anoRaw) {
    const y = Number(anoRaw);
    if (Number.isInteger(y) && y >= 1990 && y <= 2100) out.year = y;
  }

  const mediaRaw = params.get('media');
  if (mediaRaw) {
    const m = norm(mediaRaw);
    if (m === '5' || m === '5a') out.periodWindow = 5;
    else if (m === '3' || m === '3a') out.periodWindow = 3;
    else if (m === '1' || m === '1a') out.periodWindow = 1;
  }

  const escalaRaw = params.get('escala');
  if (escalaRaw) {
    const e = norm(escalaRaw);
    if (e.startsWith('quant')) out.scaleMode = 'quantile';
    else if (e.startsWith('lin')) out.scaleMode = 'linear';
  }

  const metricaRaw = params.get('metrica');
  if (metricaRaw) {
    const m = norm(metricaRaw);
    if (m.startsWith('abs')) out.metricMode = 'absolute';
    else if (m.startsWith('tax') || m === 'rate') out.metricMode = 'rate';
  }

  const porteRaw = params.get('porte');
  if (porteRaw) {
    const valid = new Set<Exclude<PopSizeBracket, 'Todas'>>();
    for (const tok of porteRaw.split(',').map((s) => s.trim()).filter(Boolean)) {
      const hit = matchOption(tok, POP_SIZE_OPTIONS);
      if (hit && hit !== 'Todas') valid.add(hit as Exclude<PopSizeBracket, 'Todas'>);
      else if (['ate20k', '20k_100k', '100k_500k', 'acima500k'].includes(tok)) {
        valid.add(tok as Exclude<PopSizeBracket, 'Todas'>);
      }
    }
    if (valid.size > 0) out.popSize = Array.from(valid);
  }

  const ufRaw = params.get('uf');
  if (ufRaw) {
    const upper = ufRaw.trim().toUpperCase();
    if (UF_BY_CODE[upper]) out.ufCode = upper;
    else if (UF_BY_SIGLA[upper]) out.ufCode = UF_BY_SIGLA[upper].code;
  }

  const munRaw = params.get('mun');
  if (munRaw) {
    const digits = munRaw.replace(/\D/g, '').slice(0, 6);
    if (digits.length === 6) {
      out.munCode = digits;
      if (!out.ufCode && UF_BY_CODE[digits.slice(0, 2)]) {
        out.ufCode = digits.slice(0, 2);
      }
    }
  }

  const visaoRaw = params.get('visao');
  if (visaoRaw && out.munCode) {
    const v = norm(visaoRaw);
    if (v.startsWith('div') || v.startsWith('bair')) out.openSubdivisions = true;
  }

  const filters: FilterState = {
    genero: [],
    faixaEtaria: [],
    racial: [],
    estciv: [],
    esc2010: [],
    lococor: [],
    renda: [],
    moradia: [],
    identidadeGenero: [],
    antecedentes: [],
  };
  let anyFilter = false;

  const setIfMatched = <K extends keyof FilterState>(
    key: K,
    raw: string | null,
    options: Array<{ value: string; label: string }>,
  ) => {
    if (!raw) return;
    const matched = new Set<string>();
    for (const tok of raw.split(',').map((s) => s.trim()).filter(Boolean)) {
      const val = matchOption(tok, options);
      if (val && val !== 'Todas') {
        matched.add(val);
      }
    }
    if (matched.size > 0) {
      filters[key] = Array.from(matched);
      anyFilter = true;
    }
  };

  setIfMatched('genero', params.get('genero'), GENERO_OPTIONS);
  setIfMatched('faixaEtaria', params.get('faixa'), FAIXA_ETARIA_OPTIONS);
  setIfMatched('racial', params.get('racial'), RACIAL_OPTIONS);
  setIfMatched('estciv', params.get('estciv'), ESTCIV_OPTIONS);
  setIfMatched('esc2010', params.get('esc'), ESC2010_OPTIONS);
  setIfMatched('lococor', params.get('loc'), LOCOCOR_OPTIONS);

  // Friendly shorthand ?dim=feminino or ?dim=preta,branca
  const dimRaw = params.get('dim');
  if (dimRaw) {
    for (const tok of dimRaw.split(',').map((s) => s.trim()).filter(Boolean)) {
      const g = matchOption(tok, GENERO_OPTIONS);
      const r = matchOption(tok, RACIAL_OPTIONS);
      const e = matchOption(tok, ESTCIV_OPTIONS);
      const sc = matchOption(tok, ESC2010_OPTIONS);
      const l = matchOption(tok, LOCOCOR_OPTIONS);
      const f = matchOption(tok, FAIXA_ETARIA_OPTIONS);
      if (g && g !== 'Todas' && !filters.genero.includes(g)) {
        filters.genero.push(g);
        anyFilter = true;
      } else if (r && r !== 'Todas' && !filters.racial.includes(r)) {
        filters.racial.push(r);
        anyFilter = true;
      } else if (e && e !== 'Todas' && !filters.estciv.includes(e)) {
        filters.estciv.push(e);
        anyFilter = true;
      } else if (sc && sc !== 'Todas' && !filters.esc2010.includes(sc)) {
        filters.esc2010.push(sc);
        anyFilter = true;
      } else if (l && l !== 'Todas' && !filters.lococor.includes(l)) {
        filters.lococor.push(l);
        anyFilter = true;
      } else if (f && f !== 'Todas' && !filters.faixaEtaria.includes(f)) {
        filters.faixaEtaria.push(f);
        anyFilter = true;
      }
    }
  }

  if (anyFilter) out.filters = filters;

  const compRaw = params.get('comp');
  if (compRaw) {
    const tokens = compRaw.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 3);
    const pinned: ComparatorItem[] = [];
    for (const tok of tokens) {
      if (tok === 'br') {
        pinned.push({
          id: 'br',
          level: 'BR',
          code: 'BR',
          name: 'Brasil',
          subtitle: 'Média nacional (27 UFs)',
        });
      } else if (tok.startsWith('uf:')) {
        const uf = tok.slice(3).toUpperCase();
        const info = UF_BY_CODE[uf] || UF_BY_SIGLA[uf];
        if (info) {
          pinned.push({
            id: `uf:${info.code}`,
            level: 'UF',
            code: info.code,
            name: info.name,
            subtitle: `Estado · ${info.sigla}`,
          });
        }
      } else if (tok.startsWith('mun:')) {
        const parts = tok.split(':');
        const code6 = (parts[2] || parts[1] || '').replace(/\D/g, '').slice(0, 6);
        const ufCode = code6.length === 6 ? code6.slice(0, 2) : '';
        if (code6.length === 6 && UF_BY_CODE[ufCode]) {
          pinned.push({
            id: `mun:${ufCode}:${code6}`,
            level: 'MUN',
            code: code6,
            ufCode,
            name: code6,
            subtitle: `${UF_BY_CODE[ufCode].sigla} · IBGE ${code6}`,
          });
        }
      }
    }
    if (pinned.length > 0) out.pinned = pinned;
  }

  return out;
}

/**
 * Serializes current dashboard state into a compact, readable query string.
 */
export function buildDashboardQuery(state: {
  tab?: string;
  year: number;
  periodWindow: PeriodWindow;
  scaleMode: ScaleMode;
  metricMode: MetricMode;
  popSize: Exclude<PopSizeBracket, 'Todas'>[];
  level: 'BR' | 'UF' | 'MUN';
  ufCode: string | null;
  munCode: string | null;
  filters: FilterState;
  pinned: ComparatorItem[];
}): string {
  const params = new URLSearchParams();
  if (state.tab && state.tab !== 'mapa' && VALID_TABS.has(state.tab)) {
    params.set('aba', state.tab);
  }
  params.set('ano', String(state.year));
  if (state.periodWindow !== 1) params.set('media', `${state.periodWindow}a`);
  if (state.scaleMode !== 'linear') params.set('escala', 'quantis');
  if (state.metricMode !== 'rate') params.set('metrica', 'abs');
  if (state.popSize.length > 0) params.set('porte', state.popSize.join(','));

  if ((state.level === 'UF' || state.level === 'MUN') && state.ufCode) {
    const sigla = UF_BY_CODE[state.ufCode]?.sigla || state.ufCode;
    params.set('uf', sigla);
    if (state.munCode) params.set('mun', state.munCode);
    if (state.level === 'MUN') params.set('visao', 'divisoes');
  }

  const f = state.filters;
  if (f.genero.length > 0) params.set('genero', f.genero.map((v) => v.toLowerCase()).join(','));
  if (f.faixaEtaria.length > 0) params.set('faixa', f.faixaEtaria.join(','));
  if (f.racial.length > 0) params.set('racial', f.racial.map((v) => norm(v)).join(','));
  if (f.estciv.length > 0) params.set('estciv', f.estciv.map((v) => norm(v)).join(','));
  if (f.esc2010.length > 0) params.set('esc', f.esc2010.map((v) => norm(v)).join(','));
  if (f.lococor.length > 0) params.set('loc', f.lococor.map((v) => norm(v)).join(','));

  if (state.pinned.length > 0) {
    params.set('comp', state.pinned.map((p) => p.id).join(','));
  }

  return `?${params.toString()}`;
}

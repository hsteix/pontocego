import {
  BreakdownDimensionKey,
  FilterState,
  LocalityRecord,
  MetricMode,
  PeriodWindow,
  PopSizeBracket,
} from '../types/data';

export const ACTIVE_FILTER_KEYS: BreakdownDimensionKey[] = [
  'genero',
  'faixaEtaria',
  'racial',
  'estciv',
  'esc2010',
  'lococor',
  'renda',
  'moradia',
  'identidadeGenero',
  'antecedentes',
];

export function getActiveFilters(filters: FilterState): Array<{
  key: BreakdownDimensionKey;
  values: string[];
}> {
  return ACTIVE_FILTER_KEYS.filter((k) => Array.isArray(filters[k]) && filters[k].length > 0).map(
    (k) => ({
      key: k,
      values: filters[k],
    }),
  );
}

export function getPeriodYears(selectedYear: number, windowSize: PeriodWindow): number[] {
  const years: number[] = [];
  for (let offset = windowSize - 1; offset >= 0; offset -= 1) {
    years.push(selectedYear - offset);
  }
  return years;
}

/**
 * Computes or estimates the filtered count for a locality record.
 * - When a single dimension is active (even with multiple categories selected, e.g. Preta + Branca),
 *   returns the EXACT sum of those categories.
 * - When multiple dimensions are active simultaneously, applies proportional marginal weighting
 *   using the record's marginals (noted transparently in methodology when microdata isn't cross-tabulated).
 */
export function getFilteredCount(
  record: LocalityRecord | undefined,
  filters: FilterState,
): { count: number | null; estimated: boolean; missingDimension: boolean } {
  if (!record) return { count: null, estimated: false, missingDimension: false };

  const active = getActiveFilters(filters);
  if (active.length === 0) {
    return { count: record.total ?? 0, estimated: false, missingDimension: false };
  }

  // Single dimension active: exact sum across all selected categories in that dimension
  if (active.length === 1) {
    const { key, values } = active[0];
    const breakdown = record[key];
    if (!breakdown) {
      // Zero-death municipality from population backbone contributes 0 deaths to every slice
      if (record.total === 0) {
        return { count: 0, estimated: false, missingDimension: false };
      }
      return { count: null, estimated: false, missingDimension: true };
    }
    const sum = values.reduce((acc, v) => acc + (breakdown[v] ?? 0), 0);
    return {
      count: sum,
      estimated: false,
      missingDimension: false,
    };
  }

  // Multiple dimensions combined: multiply each dimension's summed marginal share against total
  if (!record.total || record.total <= 0) {
    return { count: 0, estimated: true, missingDimension: false };
  }

  let factor = 1;
  let hasMissing = false;

  for (const { key, values } of active) {
    const breakdown = record[key];
    if (!breakdown) {
      hasMissing = true;
      continue;
    }
    const dimTotal = Object.values(breakdown).reduce((acc, v) => acc + (v || 0), 0);
    const denom = dimTotal > 0 ? dimTotal : record.total;
    const val = values.reduce((acc, v) => acc + (breakdown[v] ?? 0), 0);
    factor *= denom > 0 ? val / denom : 0;
  }

  if (hasMissing) {
    return { count: null, estimated: false, missingDimension: true };
  }

  return {
    count: Math.round(record.total * factor),
    estimated: true,
    missingDimension: false,
  };
}

export interface PontoCegoMetrics {
  rawTotal: number;
  racialMissing: number;
  racialPct: number | null;
  estcivMissing: number;
  estcivPct: number | null;
  lococorMissing: number;
  lococorPct: number | null;
  escMissing: number;
  escPct: number | null;
  compositePct: number | null; // Average % missing/ignored across available core fields (fallback when Obitos_Com_Lacuna is absent)
  obitosComLacuna: number | null; // Exact count of deaths with >= 1 missing core field
  lacunaDenom: number; // Denominator used for lacunaPct
  lacunaPct: number | null; // Obitos_Com_Lacuna / lacunaDenom * 100
  lacunaCoveragePct: number | null; // lacunaDenom / rawTotal * 100 (coverage of complementary dataset)
  hasExactLacuna: boolean;
  worstField: { label: string; pct: number; missing: number } | null;
  intencaoIndeterminada: number | null; // Y10–Y34 count
  intencaoDenom: number; // X60–X84 count corresponding to rows where Y10–Y34 was provided
  subnotificacaoPct: number | null; // Y10–Y34 / (X60–X84 + Y10–Y34) * 100
  hasIntencaoIndet: boolean;
}

/**
 * Classificação de completude segundo a escala de Romero & Cunha:
 * Excelente (<5%), Bom (5–10%), Regular (10–20%), Ruim (20–50%), Muito Ruim (>50%).
 */
export function getPontoCegoTier(pct: number | null): {
  label: string;
  textClass: string;
  barClass: string;
  badgeClass: string;
} {
  if (pct === null || Number.isNaN(pct)) {
    return {
      label: 'Sem base',
      textClass: 'text-neutral-500',
      barClass: 'bg-neutral-300',
      badgeClass: 'bg-neutral-100 text-neutral-600 border-neutral-200',
    };
  }
  if (pct < 5) {
    return {
      label: 'Excelente',
      textClass: 'text-emerald-700',
      barClass: 'bg-emerald-600',
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    };
  }
  if (pct < 10) {
    return {
      label: 'Bom',
      textClass: 'text-teal-700',
      barClass: 'bg-teal-600',
      badgeClass: 'bg-teal-50 text-teal-800 border-teal-200',
    };
  }
  if (pct < 20) {
    return {
      label: 'Regular',
      textClass: 'text-amber-700',
      barClass: 'bg-amber-500',
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
    };
  }
  if (pct <= 50) {
    return {
      label: 'Ruim',
      textClass: 'text-orange-700',
      barClass: 'bg-orange-600',
      badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
    };
  }
  return {
    label: 'Muito Ruim',
    textClass: 'text-[#6b1024]',
    barClass: 'bg-[#6b1024]',
    badgeClass: 'bg-[#faf4f5] text-[#6b1024] border-[#e5c6cd]',
  };
}

export function computePontoCegoFromCounts(params: {
  rawTotal: number;
  racial?: Record<string, number>;
  estciv?: Record<string, number>;
  lococor?: Record<string, number>;
  esc2010?: Record<string, number>;
  obitosComLacuna?: number | null;
  lacunaDenom?: number;
  intencaoIndeterminada?: number | null;
  intencaoDenom?: number;
}): PontoCegoMetrics {
  const {
    rawTotal,
    racial,
    estciv,
    lococor,
    esc2010,
    obitosComLacuna,
    lacunaDenom,
    intencaoIndeterminada,
    intencaoDenom,
  } = params;

  const hasIntencaoIndet =
    intencaoIndeterminada !== undefined && intencaoIndeterminada !== null;
  const effIntencaoDenom = intencaoDenom ?? rawTotal;
  const subnotificacaoPct =
    hasIntencaoIndet && effIntencaoDenom + intencaoIndeterminada > 0
      ? Math.min(
          100,
          Math.max(0, (intencaoIndeterminada / (effIntencaoDenom + intencaoIndeterminada)) * 100),
        )
      : null;

  if (rawTotal <= 0) {
    return {
      rawTotal: 0,
      racialMissing: 0,
      racialPct: null,
      estcivMissing: 0,
      estcivPct: null,
      lococorMissing: 0,
      lococorPct: null,
      escMissing: 0,
      escPct: null,
      compositePct: null,
      obitosComLacuna: null,
      lacunaDenom: 0,
      lacunaPct: null,
      lacunaCoveragePct: null,
      hasExactLacuna: false,
      worstField: null,
      intencaoIndeterminada: hasIntencaoIndet ? intencaoIndeterminada : null,
      intencaoDenom: effIntencaoDenom,
      subnotificacaoPct,
      hasIntencaoIndet,
    };
  }

  const calcMissing = (dim?: Record<string, number>): { missing: number; pct: number | null } => {
    if (!dim) return { missing: 0, pct: null };
    const totalPresent = Object.values(dim).reduce((a, b) => a + (b || 0), 0);
    if (totalPresent <= 0) return { missing: 0, pct: null };
    let known = 0;
    for (const [k, v] of Object.entries(dim)) {
      if (k === 'Ignorado' || k === 'Nulo') continue;
      known += v || 0;
    }
    const missing = Math.max(0, rawTotal - known);
    return { missing, pct: Math.min(100, (missing / rawTotal) * 100) };
  };

  const r = calcMissing(racial);
  const e = calcMissing(estciv);
  const l = calcMissing(lococor);
  const sc = calcMissing(esc2010);

  const validPcts = [r.pct, e.pct, l.pct, sc.pct].filter((v): v is number => v !== null);
  const compositePct =
    validPcts.length > 0 ? validPcts.reduce((a, b) => a + b, 0) / validPcts.length : null;

  const hasExactLacuna = obitosComLacuna !== undefined && obitosComLacuna !== null;
  const effLacunaDenom = lacunaDenom ?? rawTotal;
  const lacunaPct =
    hasExactLacuna && effLacunaDenom > 0
      ? Math.min(100, Math.max(0, (obitosComLacuna / effLacunaDenom) * 100))
      : null;
  const lacunaCoveragePct =
    hasExactLacuna && rawTotal > 0 ? Math.min(100, Math.max(0, (effLacunaDenom / rawTotal) * 100)) : null;

  const candidates = [
    { label: 'Raça/Cor', pct: r.pct, missing: r.missing },
    { label: 'Estado Civil', pct: e.pct, missing: e.missing },
    { label: 'Local', pct: l.pct, missing: l.missing },
    { label: 'Escolaridade', pct: sc.pct, missing: sc.missing },
  ].filter((c): c is { label: string; pct: number; missing: number } => c.pct !== null && c.pct > 0);
  const worstField =
    candidates.length > 0
      ? candidates.reduce((best, cur) => (cur.pct > best.pct ? cur : best))
      : null;

  return {
    rawTotal,
    racialMissing: r.missing,
    racialPct: r.pct,
    estcivMissing: e.missing,
    estcivPct: e.pct,
    lococorMissing: l.missing,
    lococorPct: l.pct,
    escMissing: sc.missing,
    escPct: sc.pct,
    compositePct,
    obitosComLacuna: hasExactLacuna ? obitosComLacuna : null,
    lacunaDenom: hasExactLacuna ? effLacunaDenom : 0,
    lacunaPct,
    lacunaCoveragePct,
    hasExactLacuna,
    worstField,
    intencaoIndeterminada: hasIntencaoIndet ? intencaoIndeterminada : null,
    intencaoDenom: hasIntencaoIndet ? effIntencaoDenom : 0,
    subnotificacaoPct,
    hasIntencaoIndet,
  };
}

function matchesSinglePopSize(
  population: number | undefined,
  bracket: PopSizeBracket,
): boolean {
  if (bracket === 'Todas') return true;
  if (!population || population <= 0) return false;
  switch (bracket) {
    case 'ate20k':
      return population <= 20000;
    case '20k_100k':
      return population > 20000 && population <= 100000;
    case '100k_500k':
      return population > 100000 && population <= 500000;
    case 'acima500k':
      return population > 500000;
    default:
      return true;
  }
}

export function matchesPopSize(
  population: number | undefined,
  bracket: PopSizeBracket | PopSizeBracket[],
): boolean {
  if (Array.isArray(bracket)) {
    if (bracket.length === 0 || bracket.includes('Todas')) return true;
    return bracket.some((b) => matchesSinglePopSize(population, b));
  }
  return matchesSinglePopSize(population, bracket);
}

function getSinglePopSizeLabel(bracket: PopSizeBracket): string {
  switch (bracket) {
    case 'ate20k':
      return 'Até 20 mil hab.';
    case '20k_100k':
      return '20 a 100 mil hab.';
    case '100k_500k':
      return '100 a 500 mil hab.';
    case 'acima500k':
      return 'Acima de 500 mil hab.';
    default:
      return 'Todos os portes';
  }
}

export function getPopSizeLabel(bracket: PopSizeBracket | PopSizeBracket[]): string {
  if (Array.isArray(bracket)) {
    const filtered = bracket.filter((b) => b !== 'Todas');
    if (filtered.length === 0) return 'Todos os portes';
    return filtered.map(getSinglePopSizeLabel).join(' + ');
  }
  return getSinglePopSizeLabel(bracket);
}

export interface AggregatedPeriodMetric {
  code: string;
  name: string;
  totalCount: number; // average annual count in period
  sumCount: number; // sum of counts over available years
  sumPop: number; // accumulated person-years population across window
  rawTotalSum: number; // unfiltered sum of deaths across period (for data quality)
  population: number; // average annual population in period
  rate: number | null; // person-time rate: (sumCount / sumPop) * 100,000
  yearsWithData: number;
  hasMissingDimension: boolean;
  isEstimated: boolean;
  months: Record<string, number>;
  breakdowns: Partial<Record<BreakdownDimensionKey, Record<string, number>>>;
  pontoCego: PontoCegoMetrics;
}

export function aggregateRecordsAcrossPeriod(
  yearlyMaps: Record<number, Record<string, LocalityRecord>>,
  yearsToAverage: number[],
  filters: FilterState,
): Record<string, AggregatedPeriodMetric> {
  const buckets = new Map<
    string,
    {
      name: string;
      sumCount: number;
      rawTotalSum: number;
      sumPop: number;
      popYears: number;
      yearsWithData: number;
      hasMissingDimension: boolean;
      isEstimated: boolean;
      months: Record<string, number>;
      breakdowns: Partial<Record<BreakdownDimensionKey, Record<string, number>>>;
      hasLacuna: boolean;
      lacunaSum: number;
      lacunaDenom: number;
      hasIntencaoIndet: boolean;
      intencaoSum: number;
      intencaoDenom: number;
    }
  >();

  for (const yr of yearsToAverage) {
    const yearMap = yearlyMaps[yr];
    if (!yearMap) continue;

    for (const [code, rec] of Object.entries(yearMap)) {
      let bucket = buckets.get(code);
      if (!bucket) {
        bucket = {
          name: rec.name || code,
          sumCount: 0,
          rawTotalSum: 0,
          sumPop: 0,
          popYears: 0,
          yearsWithData: 0,
          hasMissingDimension: false,
          isEstimated: false,
          months: {},
          breakdowns: {},
          hasLacuna: false,
          lacunaSum: 0,
          lacunaDenom: 0,
          hasIntencaoIndet: false,
          intencaoSum: 0,
          intencaoDenom: 0,
        };
        buckets.set(code, bucket);
      } else if (rec.name) {
        bucket.name = rec.name;
      }

      bucket.rawTotalSum += rec.total || 0;

      if (rec.obitosComLacuna !== undefined) {
        bucket.hasLacuna = true;
        bucket.lacunaSum += rec.obitosComLacuna;
        bucket.lacunaDenom += rec.lacunaDenom ?? (rec.total || 0);
      }
      if (rec.intencaoIndeterminada !== undefined) {
        bucket.hasIntencaoIndet = true;
        bucket.intencaoSum += rec.intencaoIndeterminada;
        bucket.intencaoDenom += rec.intencaoDenom ?? (rec.total || 0);
      }

      const filtered = getFilteredCount(rec, filters);
      if (filtered.missingDimension) {
        bucket.hasMissingDimension = true;
      } else if (filtered.count !== null) {
        bucket.sumCount += filtered.count;
        bucket.yearsWithData += 1;
        if (filtered.estimated) bucket.isEstimated = true;
      }

      if (typeof rec.population === 'number' && rec.population > 0) {
        bucket.sumPop += rec.population;
        bucket.popYears += 1;
      }

      if (rec.meses) {
        for (const [m, val] of Object.entries(rec.meses)) {
          const mm = m.padStart(2, '0');
          bucket.months[mm] = (bucket.months[mm] ?? 0) + (val || 0);
        }
      }

      for (const dimKey of ACTIVE_FILTER_KEYS) {
        const src = rec[dimKey];
        if (!src) continue;
        if (!bucket.breakdowns[dimKey]) bucket.breakdowns[dimKey] = {};
        const target = bucket.breakdowns[dimKey]!;
        for (const [cat, v] of Object.entries(src)) {
          target[cat] = (target[cat] ?? 0) + (v || 0);
        }
      }
    }
  }

  const out: Record<string, AggregatedPeriodMetric> = {};
  for (const [code, b] of buckets.entries()) {
    const avgCount = b.yearsWithData > 0 ? b.sumCount / b.yearsWithData : 0;
    const avgPop = b.popYears > 0 ? b.sumPop / b.popYears : 0;
    // Cumulative person-time rate: (total deaths in window / total person-years in window) * 100,000
    const rate = b.sumPop > 0 && b.yearsWithData > 0 ? (b.sumCount / b.sumPop) * 100000 : null;
    out[code] = {
      code,
      name: b.name,
      totalCount: avgCount,
      sumCount: b.sumCount,
      sumPop: b.sumPop,
      rawTotalSum: b.rawTotalSum,
      population: avgPop,
      rate,
      yearsWithData: b.yearsWithData,
      hasMissingDimension: b.hasMissingDimension && b.yearsWithData === 0,
      isEstimated: b.isEstimated,
      months: b.months,
      breakdowns: b.breakdowns,
      pontoCego: computePontoCegoFromCounts({
        rawTotal: b.rawTotalSum,
        racial: b.breakdowns.racial,
        estciv: b.breakdowns.estciv,
        lococor: b.breakdowns.lococor,
        esc2010: b.breakdowns.esc2010,
        obitosComLacuna: b.hasLacuna ? b.lacunaSum : undefined,
        lacunaDenom: b.hasLacuna ? b.lacunaDenom : undefined,
        intencaoIndeterminada: b.hasIntencaoIndet ? b.intencaoSum : undefined,
        intencaoDenom: b.hasIntencaoIndet ? b.intencaoDenom : undefined,
      }),
    };
  }
  return out;
}

export function getMetricValue(
  item: AggregatedPeriodMetric | undefined,
  mode: MetricMode,
): number | null {
  if (!item || item.yearsWithData === 0 || item.hasMissingDimension) return null;
  if (mode === 'rate') {
    return item.rate !== null ? item.rate : null;
  }
  return item.totalCount;
}

export function summarizeScope(items: AggregatedPeriodMetric[]): {
  totalCount: number;
  sumCount: number;
  sumPop: number;
  rawTotalSum: number;
  population: number;
  rate: number | null;
  yearsMax: number;
  isEstimated: boolean;
  months: Record<string, number>;
  breakdowns: Partial<Record<BreakdownDimensionKey, Record<string, number>>>;
  pontoCego: PontoCegoMetrics;
} {
  let totalCount = 0;
  let sumCount = 0;
  let sumPop = 0;
  let rawTotalSum = 0;
  let population = 0;
  let yearsMax = 0;
  let isEstimated = false;
  let hasLacuna = false;
  let lacunaSum = 0;
  let lacunaDenom = 0;
  let hasIntencaoIndet = false;
  let intencaoSum = 0;
  let intencaoDenom = 0;
  const months: Record<string, number> = {};
  const breakdowns: Partial<Record<BreakdownDimensionKey, Record<string, number>>> = {};

  for (const item of items) {
    if (item.yearsWithData > 0 && !item.hasMissingDimension) {
      totalCount += item.totalCount;
      sumCount += item.sumCount;
      sumPop += item.sumPop;
      if (item.isEstimated) isEstimated = true;
    }
    rawTotalSum += item.rawTotalSum;
    population += item.population;
    if (item.yearsWithData > yearsMax) yearsMax = item.yearsWithData;
    if (item.pontoCego.hasExactLacuna && item.pontoCego.obitosComLacuna !== null) {
      hasLacuna = true;
      lacunaSum += item.pontoCego.obitosComLacuna;
      lacunaDenom += item.pontoCego.lacunaDenom;
    }
    if (item.pontoCego.hasIntencaoIndet && item.pontoCego.intencaoIndeterminada !== null) {
      hasIntencaoIndet = true;
      intencaoSum += item.pontoCego.intencaoIndeterminada;
      intencaoDenom += item.pontoCego.intencaoDenom;
    }
    for (const [m, v] of Object.entries(item.months)) {
      months[m] = (months[m] ?? 0) + v;
    }
    for (const dimKey of ACTIVE_FILTER_KEYS) {
      const src = item.breakdowns[dimKey];
      if (!src) continue;
      if (!breakdowns[dimKey]) breakdowns[dimKey] = {};
      const target = breakdowns[dimKey]!;
      for (const [cat, v] of Object.entries(src)) {
        target[cat] = (target[cat] ?? 0) + v;
      }
    }
  }

  return {
    totalCount,
    sumCount,
    sumPop,
    rawTotalSum,
    population,
    // Pooled person-time rate across all included localities and years
    rate: sumPop > 0 ? (sumCount / sumPop) * 100000 : null,
    yearsMax,
    isEstimated,
    months,
    breakdowns,
    pontoCego: computePontoCegoFromCounts({
      rawTotal: rawTotalSum,
      racial: breakdowns.racial,
      estciv: breakdowns.estciv,
      lococor: breakdowns.lococor,
      esc2010: breakdowns.esc2010,
      obitosComLacuna: hasLacuna ? lacunaSum : undefined,
      lacunaDenom: hasLacuna ? lacunaDenom : undefined,
      intencaoIndeterminada: hasIntencaoIndet ? intencaoSum : undefined,
      intencaoDenom: hasIntencaoIndet ? intencaoDenom : undefined,
    }),
  };
}

export function formatNumberBR(value: number | null | undefined, decimals = 0): string {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return value.toLocaleString('pt-BR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatDeltaPercent(
  value: number | null,
  benchmark: number | null,
): { text: string; direction: 'up' | 'down' | 'neutral' } | null {
  if (value === null || benchmark === null || benchmark <= 0) return null;
  const pct = ((value - benchmark) / benchmark) * 100;
  if (Math.abs(pct) < 0.5) {
    return { text: 'na média', direction: 'neutral' };
  }
  const abs = Math.abs(pct).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  return pct > 0
    ? { text: `+${abs}% acima`, direction: 'up' }
    : { text: `−${abs}% abaixo`, direction: 'down' };
}

export interface TimeSeriesPoint {
  year: number;
  count: number;
  population: number;
  rate: number | null;
}

export function buildTimeSeries(
  yearlyMaps: Record<number, Record<string, LocalityRecord>>,
  years: number[],
  filters: FilterState,
  targetCode?: string, // if omitted, aggregates entire map (e.g. Brasil or whole UF)
): TimeSeriesPoint[] {
  const points: TimeSeriesPoint[] = [];
  for (const year of years) {
    const map = yearlyMaps[year];
    if (!map) continue;

    if (targetCode) {
      const rec = map[targetCode];
      if (!rec) continue;
      const filtered = getFilteredCount(rec, filters);
      if (filtered.missingDimension || filtered.count === null) continue;
      const pop = rec.population ?? 0;
      points.push({
        year,
        count: filtered.count,
        population: pop,
        rate: pop > 0 ? (filtered.count / pop) * 100000 : null,
      });
    } else {
      let count = 0;
      let pop = 0;
      let anyValid = false;
      for (const rec of Object.values(map)) {
        const filtered = getFilteredCount(rec, filters);
        if (!filtered.missingDimension && filtered.count !== null) {
          count += filtered.count;
          anyValid = true;
        }
        if (typeof rec.population === 'number' && rec.population > 0) {
          pop += rec.population;
        }
      }
      if (!anyValid) continue;
      points.push({
        year,
        count,
        population: pop,
        rate: pop > 0 ? (count / pop) * 100000 : null,
      });
    }
  }
  return points;
}

export interface GrowthRankingItem {
  code: string;
  name: string;
  baseYear: number;
  endYear: number;
  baseValue: number;
  endValue: number;
  baseCount: number;
  endCount: number;
  deltaPct: number;
  population: number;
}

export function computeFiveYearGrowthRanking(params: {
  yearlyMaps: Record<number, Record<string, LocalityRecord>>;
  selectedYear: number;
  availableYears: number[];
  filters: FilterState;
  metricMode: MetricMode;
  popSize: PopSizeBracket | PopSizeBracket[];
  isMunicipalLevel: boolean;
  namesMap?: Record<string, string>;
  minBaseCount?: number;
  limit?: number;
}): { items: GrowthRankingItem[]; baseYear: number | null } {
  const {
    yearlyMaps,
    selectedYear,
    availableYears,
    filters,
    metricMode,
    popSize,
    isMunicipalLevel,
    namesMap,
    minBaseCount = isMunicipalLevel ? 3 : 5,
    limit = 10,
  } = params;

  const idealBase = selectedYear - 5;
  const candidateBase = availableYears.includes(idealBase)
    ? idealBase
    : availableYears.filter((y) => y < selectedYear).slice(-5)[0] ?? null;

  if (candidateBase === null || !yearlyMaps[candidateBase] || !yearlyMaps[selectedYear]) {
    return { items: [], baseYear: null };
  }

  const baseMap = aggregateRecordsAcrossPeriod(yearlyMaps, [candidateBase], filters);
  const endMap = aggregateRecordsAcrossPeriod(yearlyMaps, [selectedYear], filters);

  const items: GrowthRankingItem[] = [];
  for (const [code, endItem] of Object.entries(endMap)) {
    const baseItem = baseMap[code];
    if (!baseItem) continue;
    if (isMunicipalLevel && !matchesPopSize(endItem.population, popSize)) continue;
    if (baseItem.totalCount < minBaseCount) continue;

    const baseVal = getMetricValue(baseItem, metricMode);
    const endVal = getMetricValue(endItem, metricMode);
    if (baseVal === null || endVal === null || baseVal <= 0) continue;

    const deltaPct = ((endVal - baseVal) / baseVal) * 100;
    items.push({
      code,
      name: (namesMap && namesMap[code]) || endItem.name,
      baseYear: candidateBase,
      endYear: selectedYear,
      baseValue: baseVal,
      endValue: endVal,
      baseCount: baseItem.totalCount,
      endCount: endItem.totalCount,
      deltaPct,
      population: endItem.population,
    });
  }

  items.sort((a, b) => b.deltaPct - a.deltaPct);
  return { items: items.slice(0, limit), baseYear: candidateBase };
}

export interface YearMonthRow {
  year: number;
  months: Record<string, number>;
  total: number;
}

export function buildYearMonthMatrix(
  yearlyMaps: Record<number, Record<string, LocalityRecord>>,
  years: number[],
  targetCode?: string,
): YearMonthRow[] {
  const rows: YearMonthRow[] = [];
  for (const year of years) {
    const map = yearlyMaps[year];
    if (!map) continue;

    const months: Record<string, number> = {};
    let total = 0;

    const addRec = (rec?: LocalityRecord) => {
      if (!rec?.meses) return;
      for (const [m, v] of Object.entries(rec.meses)) {
        const mm = m.padStart(2, '0');
        const val = v || 0;
        if (val > 0) {
          months[mm] = (months[mm] ?? 0) + val;
          total += val;
        }
      }
    };

    if (targetCode) {
      addRec(map[targetCode]);
    } else {
      for (const rec of Object.values(map)) {
        addRec(rec);
      }
    }

    if (total > 0) {
      rows.push({ year, months, total });
    }
  }
  return rows;
}

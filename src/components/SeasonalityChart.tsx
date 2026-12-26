import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, RotateCcw } from 'lucide-react';
import { formatNumberBR, YearMonthRow } from '../lib/aggregation';
import { exportSeasonalityPng } from '../lib/exportUtils';
import { MONTH_LABELS, UF_BY_CODE } from '../types/data';

interface SeasonalityChartProps {
  months: Record<string, number>;
  heatmapRows: YearMonthRow[];
  scopeTitle: string;
  scopeCode?: string;
  isMunicipalScope?: boolean;
  periodLabel: string;
  filtersSummary: string;
  fillHeight?: boolean;
}

type DailyPeriodKey = '1996_2025' | '2016_2025';
type BarMetricMode = 'count' | 'deviation';

type SeasonalityPresetId =
  | 'panel'
  | 'all'
  | 'pos_real'
  | 'pre_recessao'
  | 'recessao'
  | 'pre_pandemia'
  | 'covid'
  | 'pos_pandemia'
  | 'm_1999'
  | 'm_2001'
  | 'm_2003'
  | 'm_2008'
  | 'm_2015'
  | 'm_2019'
  | 'm_2020'
  | 'm_2021'
  | 'm_2024'
  | 'm_2025';

interface SeasonalityPreset {
  id: SeasonalityPresetId;
  group: 'periodo' | 'momento';
  label: string;
  start?: number;
  end?: number;
  highlightMonths?: string[];
  description: string;
}

const SEASONALITY_PRESETS: SeasonalityPreset[] = [
  {
    id: 'panel',
    group: 'periodo',
    label: 'Filtro do painel (ano selecionado)',
    description: 'Usa o intervalo de anos selecionado na barra superior.',
  },
  {
    id: 'all',
    group: 'periodo',
    label: '1996–2025 · Série Completa',
    start: 1996,
    end: 2025,
    description: 'Linha de base geral de 30 anos do Observatório.',
  },
  {
    id: 'pos_real',
    group: 'periodo',
    label: '1996–2007 · Pós-Real e Crises Iniciais',
    start: 1996,
    end: 2007,
    description: 'Crise cambial (98–99), Apagão (01) e expansão inicial dos CAPS.',
  },
  {
    id: 'pre_recessao',
    group: 'periodo',
    label: '2008–2013 · Pré-Recessão / Início Digital',
    start: 2008,
    end: 2013,
    description: 'Pós-crise global e início da massificação de smartphones e redes sociais.',
  },
  {
    id: 'recessao',
    group: 'periodo',
    label: '2014–2016 · Recessão Econômica',
    start: 2014,
    end: 2016,
    description: 'Queda acumulada do PIB, alta do desemprego e início do Setembro Amarelo (2015).',
  },
  {
    id: 'pre_pandemia',
    group: 'periodo',
    label: '2017–2019 · Pré-Pandemia',
    start: 2017,
    end: 2019,
    description: 'Referência imediatamente anterior à pandemia de COVID-19.',
  },
  {
    id: 'covid',
    group: 'periodo',
    label: '2020–2021 · Pandemia COVID-19',
    start: 2020,
    end: 2021,
    description: 'Isolamento social, luto coletivo e choque sanitário/econômico.',
  },
  {
    id: 'pos_pandemia',
    group: 'periodo',
    label: '2022–2024 · Pós-Pandemia e Bets',
    start: 2022,
    end: 2024,
    description: 'Inflação, superendividamento e explosão das apostas online (sem 2025 preliminar).',
  },
  {
    id: 'm_1999',
    group: 'momento',
    label: '1999 · Crise Cambial',
    start: 1999,
    end: 1999,
    highlightMonths: ['01', '02', '03', '04'],
    description: 'Faixa destacada: Jan–Abr (desvalorização do Real e choque de juros).',
  },
  {
    id: 'm_2001',
    group: 'momento',
    label: '2001 · Apagão e Lei dos CAPS',
    start: 2001,
    end: 2001,
    highlightMonths: ['04', '05', '06', '07', '08', '09'],
    description: 'Faixa destacada: Abr–Set (Lei 10.216/2001 e racionamento de energia).',
  },
  {
    id: 'm_2003',
    group: 'momento',
    label: '2003 · Estatuto do Desarmamento',
    start: 2003,
    end: 2003,
    highlightMonths: ['12'],
    description: 'Faixa destacada: Dez (aprovação do Estatuto do Desarmamento).',
  },
  {
    id: 'm_2008',
    group: 'momento',
    label: '2008 · Crise Financeira Global',
    start: 2008,
    end: 2008,
    highlightMonths: ['09', '10', '11', '12'],
    description: 'Faixa destacada: Set–Dez (contágio imediato da crise financeira global).',
  },
  {
    id: 'm_2015',
    group: 'momento',
    label: '2015 · Recessão, Set. Amarelo e Mariana',
    start: 2015,
    end: 2015,
    highlightMonths: ['09', '11', '12'],
    description: 'Faixas destacadas: Set (1º Setembro Amarelo) e Nov–Dez (Mariana/MG).',
  },
  {
    id: 'm_2019',
    group: 'momento',
    label: '2019 · Brumadinho e Lei 13.819',
    start: 2019,
    end: 2019,
    highlightMonths: ['01', '02', '04'],
    description: 'Faixas destacadas: Jan–Fev (Brumadinho/MG) e Abr (Política Nacional de Prevenção).',
  },
  {
    id: 'm_2020',
    group: 'momento',
    label: '2020 · Início da Pandemia COVID-19',
    start: 2020,
    end: 2020,
    highlightMonths: ['03', '04', '05', '06', '07', '08'],
    description: 'Faixa destacada: Mar–Ago (choque inicial e isolamento social).',
  },
  {
    id: 'm_2021',
    group: 'momento',
    label: '2021 · Pico Sanitário COVID-19',
    start: 2021,
    end: 2021,
    highlightMonths: ['03', '04', '05', '06'],
    description: 'Faixa destacada: Mar–Jun (segunda onda e pico de óbitos no país).',
  },
  {
    id: 'm_2024',
    group: 'momento',
    label: '2024 · Enchentes no RS',
    start: 2024,
    end: 2024,
    highlightMonths: ['05', '06', '07', '08', '09', '10', '11', '12'],
    description: 'Faixa destacada: Mai–Dez (útil especialmente ao filtrar pelo Rio Grande do Sul).',
  },
  {
    id: 'm_2025',
    group: 'momento',
    label: '2025 · Ano Preliminar',
    start: 2025,
    end: 2025,
    description: 'Dados preliminares de 2025 isolados para não distorcer a média de anos fechados.',
  },
];

interface DailyDateEntry {
  md: string;
  total: number;
  avg: number;
  devPct: number;
}

interface DailyScopeData {
  total: number;
  meanDaily: number;
  dow: number[]; // [Dom, Seg, Ter, Qua, Qui, Sex, Sáb]
  topHigh: DailyDateEntry[];
  topLow: DailyDateEntry[];
}

interface DailySeasonalityPayload {
  meta: Record<DailyPeriodKey, { years: number; leapYears: number; label: string }>;
  data: Record<DailyPeriodKey, Record<string, DailyScopeData>>;
}

const HEAT_STOPS = ['#f5f0f1', '#e4c2c9', '#be6d7e', '#8c263c', '#5a091b', '#1a0207'];
const DOW_LABELS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

const FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': 'Ano Novo',
  '04-21': 'Tiradentes',
  '05-01': 'Dia do Trabalho',
  '09-07': 'Independência',
  '10-12': 'N. Sra. Aparecida',
  '11-02': 'Finados',
  '11-15': 'Proclamação',
  '11-20': 'Consciência Negra',
  '12-24': 'Véspera de Natal',
  '12-25': 'Natal',
  '12-31': 'Véspera Ano Novo',
};

let dailyCache: DailySeasonalityPayload | null = null;
let dailyPromise: Promise<DailySeasonalityPayload | null> | null = null;

function loadDailySeasonality(): Promise<DailySeasonalityPayload | null> {
  if (dailyCache) return Promise.resolve(dailyCache);
  if (!dailyPromise) {
    dailyPromise = fetch('/data/sazonalidade_diaria.json')
      .then((res) => (res.ok ? (res.json() as Promise<DailySeasonalityPayload>) : null))
      .then((json) => {
        dailyCache = json;
        return json;
      })
      .catch(() => null);
  }
  return dailyPromise;
}

function formatMonthDayBR(md: string): string {
  const [m, d] = md.split('-');
  return d && m ? `${d}/${m}` : md;
}

function getHeatColor(val: number, maxVal: number): string {
  if (!val || maxVal <= 0) return '#f3f4f6';
  const ratio = Math.min(1, val / maxVal);
  const idx = Math.min(HEAT_STOPS.length - 1, Math.floor(ratio * (HEAT_STOPS.length - 1)));
  return HEAT_STOPS[idx];
}

function getHighlightRanges(highlightMonths?: string[]): Array<{ x1: string; x2: string }> {
  if (!highlightMonths || highlightMonths.length === 0) return [];
  const idxs = Array.from(
    new Set(
      highlightMonths
        .map((m) => Number(m) - 1)
        .filter((i) => i >= 0 && i < MONTH_LABELS.length),
    ),
  ).sort((a, b) => a - b);

  const ranges: Array<{ x1: string; x2: string }> = [];
  let start = idxs[0];
  let prev = idxs[0];
  for (let i = 1; i < idxs.length; i += 1) {
    if (idxs[i] === prev + 1) {
      prev = idxs[i];
    } else {
      ranges.push({ x1: MONTH_LABELS[start], x2: MONTH_LABELS[prev] });
      start = idxs[i];
      prev = idxs[i];
    }
  }
  ranges.push({ x1: MONTH_LABELS[start], x2: MONTH_LABELS[prev] });
  return ranges;
}

export function SeasonalityChart({
  months,
  heatmapRows,
  scopeTitle,
  scopeCode = 'BR',
  isMunicipalScope = false,
  periodLabel,
  filtersSummary,
  fillHeight = false,
}: SeasonalityChartProps) {
  const [viewMode, setViewMode] = useState<'bar' | 'heatmap' | 'daily'>('bar');
  const [selectedPresetId, setSelectedPresetId] = useState<SeasonalityPresetId>('panel');
  const [barMetricMode, setBarMetricMode] = useState<BarMetricMode>('count');
  const [showHistoricalRef, setShowHistoricalRef] = useState(true);
  const [showAllYears, setShowAllYears] = useState(false);
  const [dailyPeriod, setDailyPeriod] = useState<DailyPeriodKey>('1996_2025');
  const [dailyPayload, setDailyPayload] = useState<DailySeasonalityPayload | null>(dailyCache);
  const [dailyLoading, setDailyLoading] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<{
    year: number;
    monthLabel: string;
    value: number;
    yearTotal: number;
    x: number;
    y: number;
  } | null>(null);

  useEffect(() => {
    if (viewMode !== 'daily' || dailyPayload) return;
    let active = true;
    setDailyLoading(true);
    void loadDailySeasonality().then((data) => {
      if (!active) return;
      setDailyPayload(data);
      setDailyLoading(false);
    });
    return () => {
      active = false;
    };
  }, [viewMode, dailyPayload]);

  const activePreset = useMemo(
    () => SEASONALITY_PRESETS.find((p) => p.id === selectedPresetId) || SEASONALITY_PRESETS[0],
    [selectedPresetId],
  );

  // Agregação mensal do recorte selecionado (filtro do painel ou preset de período/momento)
  const activeBarMonths = useMemo<Record<string, number>>(() => {
    if (
      activePreset.id === 'panel' ||
      activePreset.start === undefined ||
      activePreset.end === undefined
    ) {
      return months;
    }
    const agg: Record<string, number> = {};
    for (const row of heatmapRows) {
      if (row.year < activePreset.start || row.year > activePreset.end) continue;
      for (const [mKey, val] of Object.entries(row.months)) {
        if (val > 0) agg[mKey] = (agg[mKey] || 0) + val;
      }
    }
    return agg;
  }, [activePreset, months, heatmapRows]);

  // Distribuição percentual histórica (1996–2025) para linha de referência proporcional
  const historicalShares = useMemo<Record<string, number>>(() => {
    const totals: Record<string, number> = {};
    let grandTotal = 0;
    for (const row of heatmapRows) {
      for (const [mKey, val] of Object.entries(row.months)) {
        if (val > 0) {
          totals[mKey] = (totals[mKey] || 0) + val;
          grandTotal += val;
        }
      }
    }
    if (grandTotal <= 0) return {};
    const shares: Record<string, number> = {};
    for (const [mKey, val] of Object.entries(totals)) {
      shares[mKey] = val / grandTotal;
    }
    return shares;
  }, [heatmapRows]);

  const totalBar = useMemo(
    () =>
      MONTH_LABELS.reduce((acc, _label, idx) => {
        const key = String(idx + 1).padStart(2, '0');
        return acc + (activeBarMonths[key] ?? 0);
      }, 0),
    [activeBarMonths],
  );

  const hasHistoricalBaseline = Object.keys(historicalShares).length > 0 && totalBar > 0;
  const effectiveBarMode: BarMetricMode =
    barMetricMode === 'deviation' && hasHistoricalBaseline ? 'deviation' : 'count';

  const barData = useMemo(() => {
    return MONTH_LABELS.map((label, idx) => {
      const key = String(idx + 1).padStart(2, '0');
      const value = activeBarMonths[key] ?? 0;
      const share = historicalShares[key] ?? 0;
      const baseline = hasHistoricalBaseline ? share * totalBar : null;
      const devPct =
        baseline !== null && baseline > 0 ? ((value - baseline) / baseline) * 100 : 0;
      return {
        key,
        month: label,
        value,
        baseline,
        devPct,
      };
    });
  }, [activeBarMonths, historicalShares, hasHistoricalBaseline, totalBar]);

  const highlightRanges = useMemo(
    () => getHighlightRanges(activePreset.highlightMonths),
    [activePreset.highlightMonths],
  );

  const peakBar = useMemo(() => {
    if (totalBar <= 0) return null;
    return barData.reduce((best, cur) => (cur.value > best.value ? cur : best), barData[0]);
  }, [barData, totalBar]);

  const peakDev = useMemo(() => {
    if (barData.length === 0) return null;
    return barData.reduce((best, cur) => (cur.devPct > best.devPct ? cur : best), barData[0]);
  }, [barData]);

  const activePeriodLabel =
    activePreset.id === 'panel' ? periodLabel : activePreset.label;

  const visibleHeatRows = useMemo(() => {
    const ordered = [...heatmapRows].sort((a, b) => b.year - a.year);
    return showAllYears ? ordered : ordered.slice(0, 12);
  }, [heatmapRows, showAllYears]);

  const maxHeatVal = useMemo(() => {
    let m = 0;
    for (const r of visibleHeatRows) {
      for (const v of Object.values(r.months)) {
        if (v > m) m = v;
      }
    }
    return m;
  }, [visibleHeatRows]);

  const dailyScopeKey = scopeCode && scopeCode !== 'BR' ? scopeCode : 'BR';
  const dailyScopeData = useMemo<DailyScopeData | null>(() => {
    if (!dailyPayload) return null;
    const periodMap = dailyPayload.data[dailyPeriod];
    return periodMap?.[dailyScopeKey] || periodMap?.BR || null;
  }, [dailyPayload, dailyPeriod, dailyScopeKey]);

  const dailyScopeLabel = useMemo(() => {
    if (dailyScopeKey === 'BR') return 'Brasil';
    return UF_BY_CODE[dailyScopeKey]?.name || scopeTitle;
  }, [dailyScopeKey, scopeTitle]);

  const dowChartData = useMemo(() => {
    if (!dailyScopeData) return [];
    const avgDow = dailyScopeData.total / 7;
    return DOW_LABELS.map((day, idx) => {
      const value = dailyScopeData.dow[idx] ?? 0;
      const devPct = avgDow > 0 ? ((value / avgDow) - 1) * 100 : 0;
      return { day, value, devPct };
    });
  }, [dailyScopeData]);

  const peakDow = useMemo(() => {
    if (dowChartData.length === 0) return null;
    return dowChartData.reduce((best, cur) => (cur.value > best.value ? cur : best), dowChartData[0]);
  }, [dowChartData]);

  const hasMonthlyData = totalBar > 0 || heatmapRows.length > 0;
  const periodPresets = SEASONALITY_PRESETS.filter((p) => p.group === 'periodo');
  const momentPresets = SEASONALITY_PRESETS.filter((p) => p.group === 'momento');

  return (
    <section
      id="sazonalidade"
      className={
        fillHeight
          ? 'flex-1 min-h-0 flex flex-col gap-3'
          : 'bg-[#fafafa] border border-[#e5e5e5] rounded-md p-4 sm:p-5'
      }
    >
      {/* Cabeçalho unificado para as 3 visões */}
      <div
        className={
          fillHeight
            ? 'flex flex-wrap items-center justify-between gap-2 shrink-0'
            : 'flex flex-wrap items-center justify-between gap-3 mb-3.5'
        }
      >
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Sazonalidade
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5 truncate">
            {viewMode === 'daily' ? (
              <>
                {dailyScopeLabel} · Padrão diário e datas recorrentes (
                {dailyPayload?.meta[dailyPeriod]?.label || '1996–2025'})
                {isMunicipalScope && ' · agregado estadual'}
              </>
            ) : (
              <>
                {scopeTitle} ·{' '}
                {viewMode === 'bar' ? activePeriodLabel : 'Série anual × mês (todos os registros)'}
                {viewMode === 'bar' && effectiveBarMode === 'count' && peakBar && (
                  <>
                    {' · '}
                    <span className="text-neutral-700 font-medium">
                      Pico: {peakBar.month} ({formatNumberBR((peakBar.value / totalBar) * 100, 1)}%)
                    </span>
                  </>
                )}
                {viewMode === 'bar' && effectiveBarMode === 'deviation' && peakDev && (
                  <>
                    {' · '}
                    <span className="text-neutral-700 font-medium">
                      Maior alta vs. padrão: {peakDev.month} (
                      {peakDev.devPct >= 0 ? '+' : ''}
                      {formatNumberBR(peakDev.devPct, 1)}%)
                    </span>
                  </>
                )}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center bg-[#f0f0f0] p-0.5 rounded border border-[#e0e0e0]"
            role="group"
            aria-label="Modo do gráfico de sazonalidade"
          >
            <button
              type="button"
              onClick={() => setViewMode('bar')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'bar'
                  ? 'bg-[#6b1024] text-white'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Barras mensais
            </button>
            <button
              type="button"
              onClick={() => setViewMode('heatmap')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'heatmap'
                  ? 'bg-[#6b1024] text-white'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Heatmap (ano × mês)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('daily')}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'daily'
                  ? 'bg-[#6b1024] text-white'
                  : 'text-neutral-700 hover:text-neutral-900'
              }`}
            >
              Padrão diário
            </button>
          </div>

          {viewMode !== 'daily' && hasMonthlyData && (
            <button
              type="button"
              onClick={() =>
                exportSeasonalityPng({
                  mode: viewMode,
                  title: scopeTitle,
                  periodLabel: viewMode === 'bar' ? activePeriodLabel : 'Série histórica ano × mês',
                  months: activeBarMonths,
                  heatmapRows: visibleHeatRows,
                  filtersSummary,
                })
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-neutral-700 hover:text-[#6b1024] bg-white border border-[#dcdcdc] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Baixar gráfico de sazonalidade em PNG"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Baixar PNG</span>
            </button>
          )}
        </div>
      </div>

      {viewMode === 'daily' ? (
        dailyLoading ? (
          <div className="flex-1 min-h-[240px] flex items-center justify-center bg-white border border-[#e5e5e5] rounded-md text-xs text-neutral-500">
            Carregando padrão diário...
          </div>
        ) : !dailyScopeData ? (
          <div className="flex-1 min-h-[240px] flex items-center justify-center bg-white border border-dashed border-[#dedede] rounded-md px-4 text-center text-xs text-neutral-500">
            Arquivo <code className="font-mono-num mx-1">public/data/sazonalidade_diaria.json</code>{' '}
            não encontrado.
          </div>
        ) : (
          <div
            className={
              fillHeight
                ? 'flex-1 min-h-[280px] flex flex-col bg-white border border-[#e5e5e5] rounded-md p-3 sm:p-4'
                : 'bg-white border border-[#e5e5e5] rounded p-3 sm:p-4'
            }
          >
            {/* Barra interna alinhada ao mesmo padrão das Barras mensais */}
            <div className="mb-3 pb-2.5 border-b border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 shrink-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-medium text-neutral-600">Período:</span>
                <div
                  className="inline-flex items-center bg-[#f2f2f2] p-0.5 rounded border border-[#e2e2e2]"
                  role="group"
                  aria-label="Período do padrão diário"
                >
                  <button
                    type="button"
                    onClick={() => setDailyPeriod('1996_2025')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dailyPeriod === '1996_2025'
                        ? 'bg-[#6b1024] text-white'
                        : 'text-neutral-700 hover:text-neutral-900'
                    }`}
                  >
                    1996–2025
                  </button>
                  <button
                    type="button"
                    onClick={() => setDailyPeriod('2016_2025')}
                    className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      dailyPeriod === '2016_2025'
                        ? 'bg-[#6b1024] text-white'
                        : 'text-neutral-700 hover:text-neutral-900'
                    }`}
                  >
                    2016–2025
                  </button>
                </div>
              </div>

              <span className="font-mono-num text-[11px] text-neutral-600">
                Total: <strong className="text-neutral-900">{formatNumberBR(dailyScopeData.total, 0)}</strong> · Média/dia:{' '}
                <strong className="text-neutral-900">{formatNumberBR(dailyScopeData.meanDaily, 2)}</strong>
              </span>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 xl:grid-cols-2 gap-4 xl:gap-0 xl:divide-x xl:divide-[#f0f0f0]">
              {/* Coluna Esquerda: Dia da Semana */}
              <div className="flex flex-col min-h-[240px] xl:pr-5">
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <h3 className="font-display text-[13px] font-semibold text-neutral-900">
                    Distribuição por Dia da Semana
                  </h3>
                  {peakDow && (
                    <span className="text-[11px] text-neutral-600">
                      Pico: <strong className="text-[#4a0616]">{peakDow.day}</strong> (
                      {peakDow.devPct >= 0 ? '+' : ''}
                      {formatNumberBR(peakDow.devPct, 1)}%)
                    </span>
                  )}
                </div>

                <div className="flex-1 min-h-[190px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dowChartData} margin={{ top: 10, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ececec" />
                      <XAxis
                        dataKey="day"
                        tick={{ fontSize: 11, fill: '#525252' }}
                        axisLine={{ stroke: '#e0e0e0' }}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 11, fill: '#737373' }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <ReferenceLine
                        y={dailyScopeData.total / 7}
                        stroke="#a3a3a3"
                        strokeDasharray="3 3"
                      />
                      <Tooltip
                        formatter={(val: unknown, _name: unknown, item: { payload?: { devPct?: number } }) => {
                          const n = Number(val);
                          const dev = item?.payload?.devPct ?? 0;
                          const sign = dev >= 0 ? '+' : '';
                          return [
                            `${formatNumberBR(n, 0)} (${sign}${formatNumberBR(dev, 1)}% vs. média)`,
                            'Óbitos',
                          ];
                        }}
                        contentStyle={{
                          fontSize: '12px',
                          borderRadius: '4px',
                          border: '1px solid #e5e5e5',
                        }}
                      />
                      <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                        {dowChartData.map((entry, idx) => (
                          <Cell
                            key={`dow-${idx}`}
                            fill={
                              peakDow && entry.day === peakDow.day
                                ? '#3d0613'
                                : entry.devPct > 0
                                  ? '#8c263c'
                                  : '#c799a3'
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>

                <div className="mt-2 pt-2 border-t border-[#f0f0f0] text-[11px] text-neutral-500">
                  Linha tracejada = média semanal do período selecionado.
                </div>
              </div>

              {/* Coluna Direita: Top Datas Recorrentes */}
              <div className="flex flex-col min-h-[240px] xl:pl-5">
                <div className="flex items-baseline justify-between gap-2 mb-2">
                  <h3 className="font-display text-[13px] font-semibold text-neutral-900">
                    Datas com Maior Incidência Média
                  </h3>
                  <span className="text-[11px] text-neutral-500">Desvio vs. média diária</span>
                </div>

                <div className="space-y-1.5 flex-1">
                  {dailyScopeData.topHigh.map((item, idx) => {
                    const holiday = FIXED_HOLIDAYS[item.md];
                    const maxDev = Math.max(1, dailyScopeData.topHigh[0]?.devPct || 1);
                    const barWidth = Math.max(8, Math.min(100, (item.devPct / maxDev) * 100));
                    return (
                      <div key={item.md} className="flex items-center gap-2 text-xs">
                        <span className="font-mono-num text-[11px] text-neutral-400 w-4 text-right shrink-0">
                          {idx + 1}.
                        </span>
                        <span className="font-mono-num font-semibold text-neutral-900 w-11 shrink-0">
                          {formatMonthDayBR(item.md)}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1 mb-0.5">
                            <span className="text-[11px] text-neutral-600 truncate">
                              {holiday ? (
                                <span className="inline-block px-1.5 py-0.2 bg-[#faf4f5] text-[#6b1024] border border-[#e5c6cd] rounded text-[10px] font-medium">
                                  {holiday}
                                </span>
                              ) : (
                                <span>{formatNumberBR(item.avg, 1)} / ano</span>
                              )}
                            </span>
                            <span className="font-mono-num text-[11px] font-semibold text-[#6b1024] shrink-0">
                              +{formatNumberBR(item.devPct, 1)}%
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-[#f3f0f1] rounded-full overflow-hidden">
                            <div
                              className="h-full bg-[#8c263c] rounded-full"
                              style={{ width: `${barWidth}%` }}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {dailyScopeData.topLow.length > 0 && (
                  <div className="mt-2 pt-2 border-t border-[#f0f0f0] text-[11px] text-neutral-500">
                    <span className="font-medium text-neutral-700">Menores médias: </span>
                    {dailyScopeData.topLow.map((item, i) => (
                      <span key={item.md} className="font-mono-num">
                        {i > 0 && ' · '}
                        {formatMonthDayBR(item.md)} ({formatNumberBR(item.devPct, 1)}%)
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )
      ) : !hasMonthlyData ? (
        <div
          className={
            fillHeight
              ? 'flex-1 min-h-[200px] flex items-center justify-center text-center border border-dashed border-[#dedede] rounded-md bg-white px-4'
              : 'h-[130px] flex items-center justify-center text-center border border-dashed border-[#dedede] rounded bg-white px-4'
          }
        >
          <p className="text-xs text-neutral-500 max-w-md leading-relaxed">
            Sem colunas mensais (<span className="font-mono-num">m01</span> a{' '}
            <span className="font-mono-num">m12</span>) para este recorte.
          </p>
        </div>
      ) : viewMode === 'bar' ? (
        <div
          className={
            fillHeight
              ? 'flex-1 min-h-[280px] flex flex-col bg-white border border-[#e5e5e5] rounded-md p-3 sm:p-4'
              : 'bg-white border border-[#e5e5e5] rounded p-3'
          }
        >
          {/* Barra compacta de recorte + métrica */}
          {heatmapRows.length > 0 && (
            <div className="mb-2.5 pb-2.5 border-b border-[#f0f0f0] space-y-1.5 shrink-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <label
                    htmlFor="seasonality-preset-select"
                    className="text-[11px] font-medium text-neutral-600 whitespace-nowrap"
                  >
                    Recorte:
                  </label>
                  <select
                    id="seasonality-preset-select"
                    value={selectedPresetId}
                    onChange={(e) => setSelectedPresetId(e.target.value as SeasonalityPresetId)}
                    className="text-[11.5px] font-medium text-neutral-800 bg-[#fafafa] border border-[#dcdcdc] rounded px-2.5 py-1 focus:outline-none focus:ring-2 focus:ring-[#6b1024] cursor-pointer max-w-[300px]"
                  >
                    <optgroup label="Períodos">
                      {periodPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="Momentos históricos">
                      {momentPresets.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </optgroup>
                  </select>

                  {activePreset.id !== 'panel' && (
                    <button
                      type="button"
                      onClick={() => setSelectedPresetId('panel')}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-[#6b1024] bg-[#faf4f5] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded transition-colors cursor-pointer"
                      title="Voltar ao ano selecionado na barra superior"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Usar ano do painel</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {hasHistoricalBaseline && (
                    <div
                      className="inline-flex items-center bg-[#f2f2f2] p-0.5 rounded border border-[#e2e2e2]"
                      role="group"
                      aria-label="Métrica do gráfico mensal"
                    >
                      <button
                        type="button"
                        onClick={() => setBarMetricMode('count')}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors cursor-pointer ${
                          effectiveBarMode === 'count'
                            ? 'bg-[#6b1024] text-white'
                            : 'text-neutral-700 hover:text-neutral-900'
                        }`}
                      >
                        Registros
                      </button>
                      <button
                        type="button"
                        onClick={() => setBarMetricMode('deviation')}
                        className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors cursor-pointer ${
                          effectiveBarMode === 'deviation'
                            ? 'bg-[#6b1024] text-white'
                            : 'text-neutral-700 hover:text-neutral-900'
                        }`}
                      >
                        Desvio %
                      </button>
                    </div>
                  )}

                  {effectiveBarMode === 'count' && hasHistoricalBaseline && (
                    <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={showHistoricalRef}
                        onChange={(e) => setShowHistoricalRef(e.target.checked)}
                        className="accent-[#6b1024] rounded cursor-pointer"
                      />
                      <span>Ref. 1996–2025</span>
                    </label>
                  )}
                </div>
              </div>

              {activePreset.id !== 'panel' && (
                <p className="text-[11px] text-neutral-500 leading-snug">
                  {activePreset.description}{' '}
                  <span className="text-neutral-400">
                    (recorte independente do ano selecionado no slider)
                  </span>
                </p>
              )}
            </div>
          )}

          {totalBar > 0 ? (
            <>
              <div className={fillHeight ? 'flex-1 min-h-[200px] w-full' : 'h-[225px] w-full'}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={barData} margin={{ top: 10, right: 10, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ececec" />
                    <XAxis
                      dataKey="month"
                      tick={{ fontSize: 11, fill: '#525252' }}
                      axisLine={{ stroke: '#e0e0e0' }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#737373' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v: number) =>
                        effectiveBarMode === 'deviation'
                          ? `${v > 0 ? '+' : ''}${formatNumberBR(v, 0)}%`
                          : formatNumberBR(v, 0)
                      }
                    />
                    {highlightRanges.map((r, idx) => (
                      <ReferenceArea
                        key={`hl-${idx}`}
                        x1={r.x1}
                        x2={r.x2}
                        fill="#6b1024"
                        fillOpacity={0.07}
                        stroke="#6b1024"
                        strokeOpacity={0.22}
                        strokeDasharray="2 2"
                      />
                    ))}
                    {effectiveBarMode === 'deviation' && (
                      <ReferenceLine y={0} stroke="#525252" strokeWidth={1.25} />
                    )}
                    <Tooltip
                      formatter={(
                        val: unknown,
                        name: unknown,
                        item: { payload?: { value?: number; devPct?: number } },
                      ) => {
                        const n = Number(val);
                        if (name === 'baseline') {
                          return [formatNumberBR(n, 0), 'Esperado (padrão 1996–2025)'];
                        }
                        if (effectiveBarMode === 'deviation') {
                          const raw = item?.payload?.value ?? 0;
                          const pctYear = totalBar > 0 ? (raw / totalBar) * 100 : 0;
                          return [
                            `${n >= 0 ? '+' : ''}${formatNumberBR(n, 1)}% (${formatNumberBR(raw, 0)} reg. · ${formatNumberBR(pctYear, 1)}%)`,
                            'Desvio vs. 1996–2025',
                          ];
                        }
                        const pct = totalBar > 0 ? (n / totalBar) * 100 : 0;
                        const dev = item?.payload?.devPct;
                        const devTxt =
                          showHistoricalRef && dev !== undefined
                            ? ` · ${dev >= 0 ? '+' : ''}${formatNumberBR(dev, 1)}% vs. ref.`
                            : '';
                        return [
                          `${formatNumberBR(n, 0)} (${formatNumberBR(pct, 1)}%${devTxt})`,
                          'Registros',
                        ];
                      }}
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '4px',
                        border: '1px solid #e5e5e5',
                      }}
                    />
                    <Bar
                      dataKey={effectiveBarMode === 'deviation' ? 'devPct' : 'value'}
                      radius={effectiveBarMode === 'deviation' ? [2, 2, 2, 2] : [2, 2, 0, 0]}
                    >
                      {barData.map((entry, idx) => {
                        if (effectiveBarMode === 'deviation') {
                          const isTop = peakDev && entry.month === peakDev.month && entry.devPct > 0;
                          const fill = isTop
                            ? '#3d0613'
                            : entry.devPct >= 0
                              ? '#8c263c'
                              : '#c7b0b5';
                          return <Cell key={`bar-${idx}`} fill={fill} />;
                        }
                        const isPeak = peakBar && entry.month === peakBar.month;
                        return (
                          <Cell key={`bar-${idx}`} fill={isPeak ? '#3d0613' : '#8c263c'} />
                        );
                      })}
                    </Bar>
                    {effectiveBarMode === 'count' && showHistoricalRef && hasHistoricalBaseline && (
                      <Line
                        type="monotone"
                        dataKey="baseline"
                        stroke="#404040"
                        strokeWidth={1.75}
                        strokeDasharray="4 3"
                        dot={{ r: 2.5, fill: '#404040', strokeWidth: 0 }}
                        activeDot={{ r: 4, fill: '#171717' }}
                        isAnimationActive={false}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 pt-2 border-t border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                <span>
                  {effectiveBarMode === 'deviation'
                    ? 'Desvio percentual em relação ao padrão mensal de 1996–2025 (0% = esperado)'
                    : showHistoricalRef && hasHistoricalBaseline
                      ? 'Barra escura = pico · Linha tracejada = padrão histórico 1996–2025'
                      : 'Barra escura = mês de maior ocorrência no recorte'}
                  {highlightRanges.length > 0 ? ' · Faixa sombreada = meses do evento' : ''}.
                </span>
                <span className="font-mono-num text-neutral-700">
                  Total mensal somado: {formatNumberBR(totalBar, 0)}
                </span>
              </div>
            </>
          ) : (
            <p className="py-8 text-center text-xs text-neutral-500">
              Sem registros mensais neste período.
            </p>
          )}
        </div>
      ) : (
        <div
          className={
            fillHeight
              ? 'flex-1 min-h-0 flex flex-col bg-white border border-[#e5e5e5] rounded-md p-3 sm:p-4'
              : 'bg-white border border-[#e5e5e5] rounded p-3 sm:p-4'
          }
        >
          <div className={fillHeight ? 'flex-1 min-h-0 overflow-auto' : 'overflow-x-auto'}>
            <div className="min-w-[540px]">
              {/* Column headers */}
              <div className="grid grid-cols-[52px_repeat(12,minmax(0,1fr))] gap-1 mb-1">
                <span />
                {MONTH_LABELS.map((m) => (
                  <span
                    key={m}
                    className="text-center text-[10.5px] font-semibold text-neutral-600"
                  >
                    {m}
                  </span>
                ))}
              </div>

              {/* Rows */}
              <div className="space-y-1">
                {visibleHeatRows.map((row) => (
                  <div
                    key={row.year}
                    className="grid grid-cols-[52px_repeat(12,minmax(0,1fr))] gap-1 items-center"
                  >
                    <span className="font-mono-num text-[11px] font-medium text-neutral-700 pr-1 text-right">
                      {row.year}
                    </span>
                    {MONTH_LABELS.map((label, mIdx) => {
                      const key = String(mIdx + 1).padStart(2, '0');
                      const val = row.months[key] ?? 0;
                      const bg = getHeatColor(val, maxHeatVal);
                      const isDark = maxHeatVal > 0 && val / maxHeatVal > 0.45;
                      return (
                        <div
                          key={`${row.year}-${key}`}
                          onMouseEnter={(e) =>
                            setHoveredCell({
                              year: row.year,
                              monthLabel: label,
                              value: val,
                              yearTotal: row.total,
                              x: e.clientX,
                              y: e.clientY,
                            })
                          }
                          onMouseMove={(e) =>
                            setHoveredCell({
                              year: row.year,
                              monthLabel: label,
                              value: val,
                              yearTotal: row.total,
                              x: e.clientX,
                              y: e.clientY,
                            })
                          }
                          onMouseLeave={() => setHoveredCell(null)}
                          className={`h-7 rounded-[2px] flex items-center justify-center font-mono-num text-[10px] transition-transform duration-100 hover:ring-1 hover:ring-[#1a0207] cursor-default ${
                            isDark ? 'text-white' : 'text-neutral-700'
                          }`}
                          style={{ backgroundColor: bg }}
                        >
                          {val > 0 ? formatNumberBR(val, 0) : ''}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="mt-3 pt-2.5 border-t border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
            <div className="flex items-center gap-2">
              <span>Menor</span>
              <div className="flex h-2.5 w-24 rounded-[2px] overflow-hidden border border-[#e5e5e5]">
                {HEAT_STOPS.map((c, i) => (
                  <span key={i} className="flex-1 h-full" style={{ backgroundColor: c }} />
                ))}
              </div>
              <span>Maior ({formatNumberBR(maxHeatVal, 0)})</span>
            </div>

            {heatmapRows.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllYears((v) => !v)}
                className="text-[#6b1024] font-medium hover:underline cursor-pointer"
              >
                {showAllYears
                  ? 'Mostrar últimos 12 anos'
                  : `Mostrar todos os ${heatmapRows.length} anos`}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Heatmap Hover Tooltip */}
      {hoveredCell && (
        <div
          className="fixed z-50 pointer-events-none bg-neutral-900/95 text-white rounded px-2.5 py-1.5 shadow-lg text-[11px]"
          style={{
            left: Math.min(hoveredCell.x + 12, window.innerWidth - 180),
            top: Math.max(12, hoveredCell.y - 46),
          }}
        >
          <div className="font-semibold">
            {hoveredCell.monthLabel} / {hoveredCell.year}
          </div>
          <div className="font-mono-num text-neutral-200">
            {formatNumberBR(hoveredCell.value, 0)} registros (
            {hoveredCell.yearTotal > 0
              ? `${formatNumberBR((hoveredCell.value / hoveredCell.yearTotal) * 100, 1)}% do ano`
              : '—'}
            )
          </div>
        </div>
      )}
    </section>
  );
}
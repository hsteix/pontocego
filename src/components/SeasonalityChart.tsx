import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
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
  shortLabel: string;
  start?: number;
  end?: number;
  highlightMonths?: string[];
  description: string;
}

const SEASONALITY_PRESETS: SeasonalityPreset[] = [
  {
    id: 'panel',
    group: 'periodo',
    label: 'Filtro do painel',
    shortLabel: 'Filtro do painel',
    description: 'Usa o intervalo de anos selecionado na barra lateral.',
  },
  {
    id: 'all',
    group: 'periodo',
    label: 'Série Completa (1996–2025)',
    shortLabel: '1996–2025',
    start: 1996,
    end: 2025,
    description: 'Linha de base geral de 30 anos do Observatório.',
  },
  {
    id: 'pos_real',
    group: 'periodo',
    label: 'Pós-Real e Crises Iniciais (1996–2007)',
    shortLabel: '1996–2007',
    start: 1996,
    end: 2007,
    description: 'Crise cambial (98–99), Apagão (01) e expansão inicial dos CAPS.',
  },
  {
    id: 'pre_recessao',
    group: 'periodo',
    label: 'Pré-Recessão / Início Digital (2008–2013)',
    shortLabel: '2008–2013',
    start: 2008,
    end: 2013,
    description: 'Pós-crise global e início da massificação de smartphones e redes sociais.',
  },
  {
    id: 'recessao',
    group: 'periodo',
    label: 'Recessão Econômica (2014–2016)',
    shortLabel: '2014–2016',
    start: 2014,
    end: 2016,
    description: 'Queda acumulada do PIB, alta do desemprego e início do Setembro Amarelo (2015).',
  },
  {
    id: 'pre_pandemia',
    group: 'periodo',
    label: 'Pré-Pandemia (2017–2019)',
    shortLabel: '2017–2019',
    start: 2017,
    end: 2019,
    description: 'Referência limpa imediatamente anterior à COVID-19.',
  },
  {
    id: 'covid',
    group: 'periodo',
    label: 'Pandemia COVID-19 (2020–2021)',
    shortLabel: '2020–2021',
    start: 2020,
    end: 2021,
    description: 'Isolamento social, luto coletivo e choque sanitário/econômico.',
  },
  {
    id: 'pos_pandemia',
    group: 'periodo',
    label: 'Pós-Pandemia e Bets (2022–2024)',
    shortLabel: '2022–2024',
    start: 2022,
    end: 2024,
    description: 'Inflação, superendividamento e explosão das apostas online (sem 2025 preliminar).',
  },
  {
    id: 'm_1999',
    group: 'momento',
    label: 'Crise Cambial (1999)',
    shortLabel: '1999 · Crise Cambial',
    start: 1999,
    end: 1999,
    highlightMonths: ['01', '02', '03', '04'],
    description: 'Destaque em âmbar para Jan–Abr (desvalorização do Real e choque de juros).',
  },
  {
    id: 'm_2001',
    group: 'momento',
    label: 'Apagão e Lei dos CAPS (2001)',
    shortLabel: '2001 · Apagão / CAPS',
    start: 2001,
    end: 2001,
    highlightMonths: ['04', '05', '06', '07', '08', '09'],
    description: 'Destaque em âmbar para Abr–Set (Lei 10.216/2001 e racionamento de energia).',
  },
  {
    id: 'm_2003',
    group: 'momento',
    label: 'Estatuto do Desarmamento (2003)',
    shortLabel: '2003 · Desarmamento',
    start: 2003,
    end: 2003,
    highlightMonths: ['12'],
    description: 'Ano de aprovação do Estatuto do Desarmamento (dez/2003) e turbulência pós-eleitoral.',
  },
  {
    id: 'm_2008',
    group: 'momento',
    label: 'Crise Financeira Global (2008)',
    shortLabel: '2008 · Crise Global',
    start: 2008,
    end: 2008,
    highlightMonths: ['09', '10', '11', '12'],
    description: 'Destaque em âmbar para Set–Dez (contágio imediato da crise de 2008).',
  },
  {
    id: 'm_2015',
    group: 'momento',
    label: 'Recessão, Setembro Amarelo e Mariana (2015)',
    shortLabel: '2015 · Recessão / Mariana',
    start: 2015,
    end: 2015,
    highlightMonths: ['09', '11', '12'],
    description: 'Destaque em âmbar para Set (1º Setembro Amarelo) e Nov–Dez (rompimento em Mariana/MG).',
  },
  {
    id: 'm_2019',
    group: 'momento',
    label: 'Brumadinho e Lei 13.819 (2019)',
    shortLabel: '2019 · Brumadinho / Lei',
    start: 2019,
    end: 2019,
    highlightMonths: ['01', '02', '04'],
    description: 'Destaque em âmbar para Jan–Fev (Brumadinho/MG) e Abr (Política Nacional de Prevenção).',
  },
  {
    id: 'm_2020',
    group: 'momento',
    label: 'Início da Pandemia (2020)',
    shortLabel: '2020 · Início COVID',
    start: 2020,
    end: 2020,
    highlightMonths: ['03', '04', '05', '06', '07', '08'],
    description: 'Destaque em âmbar para Mar–Ago (choque inicial e isolamento).',
  },
  {
    id: 'm_2021',
    group: 'momento',
    label: 'Pico Sanitário COVID-19 (2021)',
    shortLabel: '2021 · Pico COVID',
    start: 2021,
    end: 2021,
    highlightMonths: ['03', '04', '05', '06'],
    description: 'Destaque em âmbar para Mar–Jun (segunda onda e pico de óbitos no país).',
  },
  {
    id: 'm_2024',
    group: 'momento',
    label: 'Enchentes no RS (2024)',
    shortLabel: '2024 · Enchentes RS',
    start: 2024,
    end: 2024,
    highlightMonths: ['05', '06', '07', '08', '09', '10', '11', '12'],
    description: 'Destaque em âmbar para Mai–Dez (útil especialmente ao filtrar pelo RS).',
  },
  {
    id: 'm_2025',
    group: 'momento',
    label: 'Ano Preliminar (2025)',
    shortLabel: '2025 · Preliminar',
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
    if (activePreset.id === 'panel' || activePreset.start === undefined || activePreset.end === undefined) {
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

  const barData = useMemo(() => {
    const highlightSet = new Set(activePreset.highlightMonths ?? []);
    return MONTH_LABELS.map((label, idx) => {
      const key = String(idx + 1).padStart(2, '0');
      const value = activeBarMonths[key] ?? 0;
      const share = historicalShares[key] ?? 0;
      const baseline = hasHistoricalBaseline ? share * totalBar : null;
      const devPct =
        baseline !== null && baseline > 0 ? ((value - baseline) / baseline) * 100 : null;
      return {
        key,
        month: label,
        value,
        baseline,
        devPct,
        isHighlight: highlightSet.has(key),
      };
    });
  }, [activeBarMonths, activePreset.highlightMonths, historicalShares, hasHistoricalBaseline, totalBar]);

  const peakBar = useMemo(() => {
    if (totalBar <= 0) return null;
    return barData.reduce((best, cur) => (cur.value > best.value ? cur : best), barData[0]);
  }, [barData, totalBar]);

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
      <div
        className={
          fillHeight
            ? 'flex flex-wrap items-center justify-between gap-2 shrink-0'
            : 'flex flex-wrap items-center justify-between gap-3 mb-3.5'
        }
      >
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            {viewMode === 'daily'
              ? 'Sazonalidade (Padrão Diário e Datas Recorrentes)'
              : 'Sazonalidade (Mês da Ocorrência)'}
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            {viewMode === 'daily' ? (
              <>
                {dailyScopeLabel} · {dailyPayload?.meta[dailyPeriod]?.label || '1996–2025'}
                {isMunicipalScope && ' (agregado estadual)'}
              </>
            ) : (
              <>
                {scopeTitle} ·{' '}
                {viewMode === 'bar' ? activePeriodLabel : 'Série anual × mês (todos os registros)'}
                {viewMode === 'bar' && peakBar && (
                  <>
                    {' · '}
                    <span className="text-neutral-700 font-medium">
                      Pico: {peakBar.month} ({formatNumberBR((peakBar.value / totalBar) * 100, 1)}%)
                    </span>
                  </>
                )}
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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

          {viewMode === 'daily' ? (
            <div
              className="inline-flex items-center bg-[#f0f0f0] p-0.5 rounded border border-[#e0e0e0]"
              role="group"
              aria-label="Período do padrão diário"
            >
              <button
                type="button"
                onClick={() => setDailyPeriod('1996_2025')}
                className={`px-2 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                className={`px-2 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dailyPeriod === '2016_2025'
                    ? 'bg-[#6b1024] text-white'
                    : 'text-neutral-700 hover:text-neutral-900'
                }`}
              >
                2016–2025
              </button>
            </div>
          ) : (
            hasMonthlyData && (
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
            )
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
          <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 xl:grid-cols-2 gap-3">
            {/* Left Card: Dia da Semana */}
            <div className="bg-white border border-[#e5e5e5] rounded-md p-3.5 flex flex-col min-h-[280px]">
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

              <div className="mt-2 pt-2 border-t border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                <span>Linha tracejada = média semanal.</span>
                <span className="font-mono-num text-neutral-700">
                  Total: {formatNumberBR(dailyScopeData.total, 0)} · Média/dia:{' '}
                  {formatNumberBR(dailyScopeData.meanDaily, 2)}
                </span>
              </div>
            </div>

            {/* Right Card: Top Datas Recorrentes */}
            <div className="bg-white border border-[#e5e5e5] rounded-md p-3.5 flex flex-col min-h-[280px]">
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
                <div className="mt-3 pt-2 border-t border-[#f0f0f0] text-[11px] text-neutral-500">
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
          {/* Seletores de Períodos e Momentos */}
          {heatmapRows.length > 0 && (
            <div className="mb-3 pb-2.5 border-b border-[#f0f0f0] space-y-1.5 shrink-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-neutral-500 mr-1">
                  Períodos:
                </span>
                {periodPresets.map((preset) => {
                  const isActive = preset.id === activePreset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedPresetId(preset.id)}
                      title={preset.description}
                      className={`px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-[#6b1024] text-white border-[#6b1024] font-medium'
                          : 'bg-[#fafafa] text-neutral-700 border-[#e0e0e0] hover:border-[#8c263c] hover:text-[#6b1024]'
                      }`}
                    >
                      {preset.shortLabel}
                    </button>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-neutral-500 mr-1">
                    Momentos:
                  </span>
                  {momentPresets.map((preset) => {
                    const isActive = preset.id === activePreset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setSelectedPresetId(preset.id)}
                        title={preset.description}
                        className={`px-2 py-0.5 text-[11px] rounded border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-[#92400e] text-white border-[#92400e] font-medium'
                            : 'bg-[#fffbeb] text-[#92400e] border-[#fde68a] hover:border-[#d97706]'
                        }`}
                      >
                        {preset.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {hasHistoricalBaseline && (
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={showHistoricalRef}
                      onChange={(e) => setShowHistoricalRef(e.target.checked)}
                      className="accent-[#6b1024] rounded cursor-pointer"
                    />
                    <span>Linha ref. 1996–2025</span>
                  </label>
                )}
              </div>

              {activePreset.id !== 'panel' && (
                <p className="text-[11px] text-neutral-500 leading-snug">
                  <strong className="text-neutral-700">{activePreset.label}:</strong>{' '}
                  {activePreset.description}
                </p>
              )}
            </div>
          )}

          {totalBar > 0 ? (
            <>
              <div className={fillHeight ? 'flex-1 min-h-[180px] w-full' : 'h-[205px] w-full'}>
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={barData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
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
                    />
                    <Tooltip
                      formatter={(
                        val: unknown,
                        name: unknown,
                        item: { payload?: { devPct?: number | null } },
                      ) => {
                        const n = Number(val);
                        if (name === 'baseline') {
                          return [formatNumberBR(n, 0), 'Esperado (padrão 1996–2025)'];
                        }
                        const pct = totalBar > 0 ? (n / totalBar) * 100 : 0;
                        const dev = item?.payload?.devPct;
                        const devTxt =
                          showHistoricalRef && dev !== null && dev !== undefined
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
                    <Bar dataKey="value" radius={[2, 2, 0, 0]}>
                      {barData.map((entry, idx) => {
                        let fill = '#8c263c';
                        if (entry.isHighlight) {
                          fill = peakBar && entry.month === peakBar.month ? '#92400e' : '#d97706';
                        } else if (peakBar && entry.month === peakBar.month) {
                          fill = '#3d0613';
                        }
                        return <Cell key={`bar-${idx}`} fill={fill} />;
                      })}
                    </Bar>
                    {showHistoricalRef && hasHistoricalBaseline && (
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
                  Barra escura = pico do recorte
                  {activePreset.highlightMonths ? ' · Âmbar = meses do evento' : ''}
                  {showHistoricalRef && hasHistoricalBaseline
                    ? ' · Linha tracejada = padrão histórico 1996–2025'
                    : ''}
                  .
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
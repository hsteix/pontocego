import { useEffect, useMemo, useState } from 'react';
import {
CartesianGrid,
  LabelList,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { aggregateRecordsAcrossPeriod, buildTimeSeries } from '../lib/aggregation';
import { FilterState, LocalityRecord, UF_BY_CODE } from '../types/data';

type UfDeterminantKey =
  | 'pibPerCapita'
  | 'gini'
  | 'alcoolSimTaxa'
  | 'alcoolVigitelPct'
  | 'alcoolPnsPct'
  | 'semReligiaoPct';

interface DeterminantesDataset {
  meta?: {
    updatedAt?: string;
    sources?: Record<string, string>;
  };
  nacional?: Record<string, { alcoolOmsLitros?: number }>;
  uf?: Record<string, Record<string, Partial<Record<UfDeterminantKey, number>>>>;
}

interface DeterminantsTabProps {
  brasilData: Record<number, Record<string, LocalityRecord>>;
  availableYears: number[];
  selectedYear: number;
filters: FilterState;
  filtersSummary: string;
  hasActiveFilters?: boolean;
  onResetFilters?: () => void;
}

interface IndicatorConfig {
  key: UfDeterminantKey;
  label: string;
  shortLabel: string;
  unit: string;
  format: (v: number) => string;
  note?: string;
}

const INDICATORS: IndicatorConfig[] = [
  {
    key: 'pibPerCapita',
    label: 'PIB per capita (IBGE)',
    shortLabel: 'PIB per capita',
    unit: 'R$',
    format: (v) =>
      `R$ ${v.toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`,
  },
  {
    key: 'gini',
    label: 'Índice de Gini (PNAD Contínua)',
    shortLabel: 'Gini',
    unit: 'índice',
    format: (v) => v.toFixed(3),
  },
  {
    key: 'alcoolSimTaxa',
    label: 'Mortalidade por Álcool — SIM (F10+K70)',
    shortLabel: 'Álcool SIM / 100 mil',
    unit: '/ 100 mil',
    format: (v) => `${v.toFixed(2)}/100 mil`,
  },
  {
    key: 'alcoolVigitelPct',
    label: 'Consumo Abusivo de Álcool — Vigitel (Capitais)',
    shortLabel: 'Vigitel (%)',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
    note: 'Proxy baseada nas 26 capitais e DF (sem coleta em 2022).',
  },
  {
    key: 'alcoolPnsPct',
    label: 'Consumo Abusivo de Álcool — PNS (UF inteira)',
    shortLabel: 'PNS (%)',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
    note: 'Cortes representativos da UF inteira (2013 e 2019).',
  },
  {
    key: 'semReligiaoPct',
    label: 'População Sem Religião — Censo IBGE',
    shortLabel: 'Sem religião (%)',
    unit: '%',
    format: (v) => `${v.toFixed(1)}%`,
    note: 'Em 2022, o Censo investigou religião para pessoas de 10 anos ou mais.',
  },
];

const REGION_META: Record<string, { name: string; color: string }> = {
  '1': { name: 'Norte', color: '#0f766e' },
  '2': { name: 'Nordeste', color: '#d97706' },
  '3': { name: 'Sudeste', color: '#6b1024' },
  '4': { name: 'Sul', color: '#1d4ed8' },
  '5': { name: 'Centro-Oeste', color: '#7c3aed' },
};

function computeLinearStats(points: Array<{ x: number; y: number }>) {
  const n = points.length;
  if (n < 3) return null;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (const p of points) {
    const dx = p.x - meanX;
    const dy = p.y - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  if (denX === 0 || denY === 0) return null;
  const r = num / Math.sqrt(denX * denY);
  const slope = num / denX;
  const intercept = meanY - slope * meanX;
  const xs = points.map((p) => p.x);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  return {
    n,
    r,
    r2: r * r,
    slope,
    intercept,
    segment: [
      { x: minX, y: Number((slope * minX + intercept).toFixed(2)) },
      { x: maxX, y: Number((slope * maxX + intercept).toFixed(2)) },
    ] as [{ x: number; y: number }, { x: number; y: number }],
  };
}

export function DeterminantsTab({
  brasilData,
  availableYears,
  selectedYear,
filters,
  filtersSummary,
  hasActiveFilters = false,
  onResetFilters,
}: DeterminantsTabProps) {
  const [dataset, setDataset] = useState<DeterminantesDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [indicatorKey, setIndicatorKey] = useState<UfDeterminantKey>('alcoolSimTaxa');
  const [scatterYear, setScatterYear] = useState<number>(selectedYear);
 const [seriesScope, setSeriesScope] = useState<string>('BR_OMS'); // 'BR_OMS' ou ufCode ('33', '35'...)
  const [showUfLabels, setShowUfLabels] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch('/data/determinantes_uf.json')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<DeterminantesDataset>;
      })
      .then((json) => {
        if (active) {
          setDataset(json);
          setError(null);
        }
      })
      .catch((err) => {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : 'Não foi possível carregar determinantes_uf.json.',
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const activeIndicator = useMemo(
    () => INDICATORS.find((i) => i.key === indicatorKey) || INDICATORS[0],
    [indicatorKey],
  );

  // Anos disponíveis em comum entre brasilData e o indicador selecionado
  const indicatorYears = useMemo(() => {
    if (!dataset?.uf) return [];
    return availableYears.filter((yr) => {
      const yearSlot = dataset.uf?.[String(yr)];
      if (!yearSlot) return false;
      return Object.values(yearSlot).some(
        (ufObj) => typeof ufObj?.[indicatorKey] === 'number',
      );
    });
  }, [dataset, availableYears, indicatorKey]);

  // Ajusta scatterYear automaticamente se o ano atual não existir no indicador escolhido
  useEffect(() => {
    if (indicatorYears.length === 0) return;
    if (!indicatorYears.includes(scatterYear)) {
      const closest = indicatorYears.reduce((prev, curr) =>
        Math.abs(curr - selectedYear) < Math.abs(prev - selectedYear) ? curr : prev,
      );
      setScatterYear(closest);
    }
  }, [indicatorYears, scatterYear, selectedYear]);

  // Pontos do gráfico de dispersão (cross-section por UF)
  const scatterPoints = useMemo(() => {
    if (!dataset?.uf) return [];
    const detYear = dataset.uf[String(scatterYear)];
    if (!detYear) return [];
    const suicideMap = aggregateRecordsAcrossPeriod(brasilData, [scatterYear], filters);

    const pts: Array<{
      ufCode: string;
      sigla: string;
      name: string;
      regionCode: string;
      x: number;
      y: number;
    }> = [];

    for (const [ufCode, ufMeta] of Object.entries(UF_BY_CODE)) {
      const xVal = detYear[ufCode]?.[indicatorKey];
      const yVal = suicideMap[ufCode]?.rate;
      if (typeof xVal === 'number' && typeof yVal === 'number') {
        pts.push({
          ufCode,
          sigla: ufMeta.sigla,
          name: ufMeta.name,
          regionCode: ufCode.slice(0, 1),
          x: xVal,
          y: Number(yVal.toFixed(2)),
        });
      }
    }
    return pts;
  }, [dataset, scatterYear, brasilData, filters, indicatorKey]);

  const stats = useMemo(() => computeLinearStats(scatterPoints), [scatterPoints]);

  const pointsByRegion = useMemo(() => {
    const grouped: Record<string, typeof scatterPoints> = {};
    for (const r of Object.keys(REGION_META)) grouped[r] = [];
    for (const p of scatterPoints) {
      if (grouped[p.regionCode]) grouped[p.regionCode].push(p);
    }
    return grouped;
  }, [scatterPoints]);

  // Série paralela (longitudinal): Brasil OMS ou UF individual vs indicador selecionado
  const parallelSeries = useMemo(() => {
    if (!dataset) return [];
    if (seriesScope === 'BR_OMS') {
      const brSeries = buildTimeSeries(brasilData, availableYears, filters);
      return brSeries
        .map((pt) => {
          const oms = dataset.nacional?.[String(pt.year)]?.alcoolOmsLitros;
          return {
            year: pt.year,
            suicideRate: pt.rate !== null ? Number(pt.rate.toFixed(2)) : null,
            determinant: typeof oms === 'number' ? oms : null,
          };
        })
        .filter((d) => d.suicideRate !== null && d.determinant !== null);
    }

    const ufSeries = buildTimeSeries(brasilData, availableYears, filters, seriesScope);
    return ufSeries
      .map((pt) => {
        const detVal = dataset.uf?.[String(pt.year)]?.[seriesScope]?.[indicatorKey];
        return {
          year: pt.year,
          suicideRate: pt.rate !== null ? Number(pt.rate.toFixed(2)) : null,
          determinant: typeof detVal === 'number' ? detVal : null,
        };
      })
      .filter((d) => d.suicideRate !== null && d.determinant !== null);
  }, [dataset, seriesScope, brasilData, availableYears, filters, indicatorKey]);

  if (loading) {
    return (
      <div className="flex-1 min-h-[240px] flex items-center justify-center text-xs text-neutral-500">
        Carregando determinantes socioeconômicos...
      </div>
    );
  }

  if (error || !dataset) {
    return (
      <div className="p-4 bg-[#faf4f5] border border-[#e5c6cd] rounded text-xs text-neutral-800">
        Erro ao carregar <code className="font-mono-num">public/data/determinantes_uf.json</code>:{' '}
        {error}
      </div>
    );
  }

  const ufOptions = Object.entries(UF_BY_CODE).sort((a, b) =>
    a[1].name.localeCompare(b[1].name, 'pt-BR'),
  );

  return (
    <div className="space-y-4 pb-4">
      {/* Cabeçalho e Controles */}
      <div className="bg-[#fafafa] border border-[#e5e5e5] rounded p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-medium text-neutral-600">
            Determinante (Eixo X):
          </label>
          <select
            value={indicatorKey}
            onChange={(e) => setIndicatorKey(e.target.value as UfDeterminantKey)}
            className="text-xs bg-white border border-[#d4d4d4] rounded px-2.5 py-1.5 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
          >
            {INDICATORS.map((ind) => (
              <option key={ind.key} value={ind.key}>
                {ind.label}
              </option>
            ))}
          </select>

          <label className="text-[11px] font-medium text-neutral-600 ml-1">Ano:</label>
          <select
            value={scatterYear}
            onChange={(e) => setScatterYear(Number(e.target.value))}
            className="text-xs font-mono-num bg-white border border-[#d4d4d4] rounded px-2 py-1.5 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
          >
            {indicatorYears.map((yr) => (
              <option key={yr} value={yr}>
                {yr}
              </option>
            ))}
          </select>
        </div>

<div className="flex items-center gap-2 text-[11px] text-neutral-500">
          <span>
            Recorte de suicídios:{' '}
            <span className="font-medium text-neutral-700">{filtersSummary}</span>
          </span>
          {hasActiveFilters && onResetFilters && (
            <button
              type="button"
              onClick={onResetFilters}
              className="px-2 py-0.5 text-[10.5px] font-medium text-[#6b1024] bg-[#faf4f5] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded cursor-pointer"
            >
              Limpar
            </button>
          )}
        </div>
      </div>

      {hasActiveFilters && (
        <div className="px-3 py-1.5 bg-amber-50 border border-amber-200 rounded text-[11px] text-amber-900">
          Atenção: com filtro demográfico ativo, a taxa de suicídio exibida nos gráficos é calculada
          sobre a <strong>população total da UF</strong> (sem denominador específico do subgrupo).
        </div>
      )}

      {/* Cards de Estatística Ecológica */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="border border-[#e5e5e5] rounded p-2.5 bg-white">
          <div className="text-[10.5px] text-neutral-500 uppercase tracking-wide">
            Correlação (Pearson r)
          </div>
          <div className="font-mono-num text-lg font-semibold text-[#4a0616] mt-0.5">
            {stats ? stats.r.toFixed(3) : '—'}
          </div>
        </div>
        <div className="border border-[#e5e5e5] rounded p-2.5 bg-white">
          <div className="text-[10.5px] text-neutral-500 uppercase tracking-wide">
            Explicação linear (R²)
          </div>
          <div className="font-mono-num text-lg font-semibold text-neutral-900 mt-0.5">
            {stats ? `${(stats.r2 * 100).toFixed(1)}%` : '—'}
          </div>
        </div>
        <div className="border border-[#e5e5e5] rounded p-2.5 bg-white">
          <div className="text-[10.5px] text-neutral-500 uppercase tracking-wide">
            UFs pareadas ({scatterYear})
          </div>
          <div className="font-mono-num text-lg font-semibold text-neutral-900 mt-0.5">
            {scatterPoints.length} / 27
          </div>
        </div>
<div className="border border-[#e5c6cd] bg-[#faf4f5] rounded p-2.5 flex flex-col justify-center">
          <div className="text-[11px] font-semibold text-[#4a0616] leading-tight">
            {!stats
              ? 'Amostra insuficiente'
              : Math.abs(stats.r) < 0.2
                ? 'Associação linear desprezível'
                : `${stats.r > 0 ? 'Associação positiva' : 'Associação negativa'} ${
                    Math.abs(stats.r) >= 0.6
                      ? 'forte'
                      : Math.abs(stats.r) >= 0.4
                        ? 'moderada'
                        : 'fraca'
                  }`}
          </div>
          <p className="text-[10px] leading-snug text-neutral-600 mt-0.5">
            Correlação ecológica entre UFs — não implica causalidade individual.
          </p>
        </div>
      </div>

      {/* Grid de Gráficos */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Bloco 1: Dispersão por UF */}
        <div className="border border-[#e5e5e5] rounded p-3.5 bg-white">
<div className="mb-2 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-xs font-display font-semibold text-neutral-900">
                Dispersão por UF ({scatterYear}): {activeIndicator.shortLabel} × Taxa de Suicídio
              </h3>
              {activeIndicator.note && (
                <p className="text-[11px] text-neutral-500 mt-0.5">{activeIndicator.note}</p>
              )}
            </div>
            <label className="inline-flex items-center gap-1.5 text-[11px] text-neutral-600 cursor-pointer select-none shrink-0">
              <input
                type="checkbox"
                checked={showUfLabels}
                onChange={(e) => setShowUfLabels(e.target.checked)}
                className="accent-[#6b1024] rounded cursor-pointer"
              />
              <span>Siglas (UF)</span>
            </label>
          </div>

          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart margin={{ top: 12, right: 16, bottom: 18, left: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#ececec" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name={activeIndicator.shortLabel}
                  tick={{ fontSize: 11 }}
                  domain={['auto', 'auto']}
                  label={{
                    value: `${activeIndicator.shortLabel} (${activeIndicator.unit})`,
                    position: 'insideBottom',
                    offset: -10,
                    fontSize: 11,
                    fill: '#525252',
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="Suicídio / 100 mil"
                  tick={{ fontSize: 11 }}
                  domain={['auto', 'auto']}
                  label={{
                    value: 'Suicídio / 100 mil',
                    angle: -90,
                    position: 'insideLeft',
                    fontSize: 11,
                    fill: '#525252',
                  }}
                />
                <Tooltip
                  cursor={{ strokeDasharray: '3 3' }}
                  content={({ active, payload }) => {
                    if (!active || !payload || !payload.length) return null;
                    const p = payload[0].payload as (typeof scatterPoints)[number];
                    return (
                      <div className="bg-white border border-[#dcdcdc] rounded shadow-sm px-2.5 py-2 text-[11px]">
                        <div className="font-semibold text-neutral-900">
                          {p.name} ({p.sigla})
                        </div>
                        <div className="text-neutral-700 mt-0.5">
                          {activeIndicator.shortLabel}:{' '}
                          <span className="font-mono-num font-semibold">
                            {activeIndicator.format(p.x)}
                          </span>
                        </div>
                        <div className="text-[#6b1024]">
                          Suicídio:{' '}
                          <span className="font-mono-num font-semibold">
                            {p.y.toFixed(2)} / 100 mil
                          </span>
                        </div>
                      </div>
                    );
                  }}
                />
                <Legend wrapperStyle={{ fontSize: 11, paddingTop: 6 }} />
                {stats && (
                  <ReferenceLine
                    segment={stats.segment}
                    stroke="#6b1024"
                    strokeDasharray="5 4"
                    strokeWidth={1.5}
                    ifOverflow="extendDomain"
                  />
                )}
{Object.entries(REGION_META).map(([rCode, meta]) => (
                  <Scatter
                    key={rCode}
                    name={meta.name}
                    data={pointsByRegion[rCode]}
                    fill={meta.color}
                  >
                    {showUfLabels && (
                      <LabelList
                        dataKey="sigla"
                        position="top"
                        offset={5}
                        style={{ fontSize: 9.5, fill: '#404040', fontWeight: 600 }}
                      />
                    )}
                  </Scatter>
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Bloco 2: Série Paralela (Longitudinal) */}
        <div className="border border-[#e5e5e5] rounded p-3.5 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div>
              <h3 className="text-xs font-display font-semibold text-neutral-900">
                Evolução Paralela (Longitudinal)
              </h3>
              <p className="text-[11px] text-neutral-500">
                {seriesScope === 'BR_OMS'
                  ? 'Brasil: Suicídio (/100 mil) × Álcool OMS (litros per capita 15+)'
                  : `${UF_BY_CODE[seriesScope]?.name || seriesScope}: Suicídio (/100 mil) × ${activeIndicator.shortLabel}`}
              </p>
            </div>
            <select
              value={seriesScope}
              onChange={(e) => setSeriesScope(e.target.value)}
              className="text-[11px] bg-[#fafafa] border border-[#d4d4d4] rounded px-2 py-1 text-neutral-800 focus:outline-none focus:ring-2 focus:ring-[#6b1024]"
            >
              <option value="BR_OMS">Brasil · Álcool OMS (litros per capita)</option>
              <optgroup label="Comparar por UF (indicador selecionado)">
                {ufOptions.map(([code, uf]) => (
                  <option key={code} value={code}>
                    {uf.name} ({uf.sigla})
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {parallelSeries.length < 2 ? (
            <div className="h-[320px] flex items-center justify-center text-xs text-neutral-500 text-center px-4">
              Este indicador possui poucos cortes temporais para curva longitudinal nesta UF.
              Selecione um indicador anual (PIB, Gini, Álcool SIM, Vigitel) ou o recorte Brasil ·
              OMS.
            </div>
          ) : (
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={parallelSeries} margin={{ top: 12, right: 12, bottom: 8, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ececec" />
                  <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                  <YAxis
                    yAxisId="left"
                    tick={{ fontSize: 11 }}
                    stroke="#6b1024"
                    domain={['auto', 'auto']}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: 11 }}
                    stroke="#0f766e"
                    domain={['auto', 'auto']}
                  />
                  <Tooltip
                    contentStyle={{ fontSize: 11 }}
formatter={(value: unknown, name: unknown) => {
  const num = Number(value);
  const label = String(name ?? '');
  if (label.includes('Suicídio')) return [`${num.toFixed(2)} / 100 mil`, label];
  if (seriesScope === 'BR_OMS') return [`${num.toFixed(2)} L/hab`, label];
  return [activeIndicator.format(num), label];
}}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Line
                    yAxisId="left"
                    type="monotone"
                    dataKey="suicideRate"
                    name="Suicídio (/ 100 mil)"
                    stroke="#6b1024"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="determinant"
                    name={
                      seriesScope === 'BR_OMS'
                        ? 'Álcool OMS (L per capita 15+)'
                        : `${activeIndicator.shortLabel} (${activeIndicator.unit})`
                    }
                    stroke="#0f766e"
                    strokeWidth={2}
                    dot={{ r: 2.5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Rodapé de Fontes */}
      {dataset.meta?.sources && (
        <div className="text-[10.5px] text-neutral-500 border-t border-[#ececec] pt-2.5 leading-relaxed">
          <span className="font-semibold text-neutral-700">Fontes compiladas:</span>{' '}
          {Object.values(dataset.meta.sources).join(' · ')}
          {dataset.meta.updatedAt ? ` (atualizado em ${dataset.meta.updatedAt})` : ''}.
        </div>
      )}
    </div>
  );
}
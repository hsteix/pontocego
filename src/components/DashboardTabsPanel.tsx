import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRightLeft } from 'lucide-react';
import {
  AggregatedPeriodMetric,
  formatDeltaPercent,
  formatNumberBR,
  getMetricValue,
  getPontoCegoTier,
  GrowthRankingItem,
  PontoCegoMetrics,
  TimeSeriesPoint,
} from '../lib/aggregation';
import { MetricMode, PeriodWindow } from '../types/data';

export type DashboardTabKey =
  | 'mapa'
  | 'perfil'
  | 'sazonalidade'
  | 'serie'
  | 'ranking'
  | 'pontoCego'
  | 'observacoes'
  | 'comparador'
  | 'metodologia';

interface SerieHistoricaTabProps {
  scopeTitle: string;
  metricMode: MetricMode;
  selectedYear: number;
  timeSeries: TimeSeriesPoint[];
  filtersSummary: string;
  hasAnyData: boolean;
  onOpenAdmin: () => void;
}

export function SerieHistoricaTab({
  scopeTitle,
  metricMode,
  selectedYear,
  timeSeries,
  filtersSummary,
  hasAnyData,
  onOpenAdmin,
}: SerieHistoricaTabProps) {
  const activePoint = timeSeries.find((p) => p.year === selectedYear);
  const firstPoint = timeSeries[0];
  const lastPoint = timeSeries[timeSeries.length - 1];

  const getVal = (p: TimeSeriesPoint | undefined): number | null => {
    if (!p) return null;
    return metricMode === 'rate' ? p.rate : p.count;
  };

  const validValues = timeSeries
    .map((p) => getVal(p))
    .filter((v): v is number => v !== null && !Number.isNaN(v));
  const maxVal = validValues.length > 0 ? Math.max(...validValues) : null;
  const minVal = validValues.length > 0 ? Math.min(...validValues) : null;
  const maxPt = maxVal !== null ? timeSeries.find((p) => getVal(p) === maxVal) : undefined;
  const minPt = minVal !== null ? timeSeries.find((p) => getVal(p) === minVal) : undefined;

  const firstVal = getVal(firstPoint);
  const lastVal = getVal(lastPoint);
  const totalDeltaPct =
    firstVal !== null && lastVal !== null && firstVal > 0
      ? ((lastVal - firstVal) / firstVal) * 100
      : null;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Série Histórica — {scopeTitle}
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            {metricMode === 'rate' ? 'Taxa por 100 mil habitantes' : 'Registros absolutos'} ·{' '}
            {filtersSummary}
          </p>
        </div>
        {timeSeries.length >= 2 && (
          <span className="text-[11px] text-neutral-500 font-mono-num shrink-0">
            {firstPoint.year}–{lastPoint.year} ({timeSeries.length} anos)
          </span>
        )}
      </div>

      {/* Compact inline summary strip */}
      {timeSeries.length >= 1 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
          <div className="bg-[#fafafa] border border-[#e5e5e5] rounded px-3 py-2">
            <div className="text-[10.5px] text-neutral-500">Ano {selectedYear}</div>
            <div className="font-mono-num text-base font-semibold text-[#6b1024] mt-0.5">
              {formatNumberBR(getVal(activePoint), metricMode === 'rate' ? 2 : 0)}
            </div>
          </div>
          <div className="bg-[#fafafa] border border-[#e5e5e5] rounded px-3 py-2">
            <div className="text-[10.5px] text-neutral-500">
              Menor ({minPt?.year ?? '—'})
            </div>
            <div className="font-mono-num text-base font-semibold text-neutral-900 mt-0.5">
              {formatNumberBR(minVal, metricMode === 'rate' ? 2 : 0)}
            </div>
          </div>
          <div className="bg-[#fafafa] border border-[#e5e5e5] rounded px-3 py-2">
            <div className="text-[10.5px] text-neutral-500">
              Maior ({maxPt?.year ?? '—'})
            </div>
            <div className="font-mono-num text-base font-semibold text-neutral-900 mt-0.5">
              {formatNumberBR(maxVal, metricMode === 'rate' ? 2 : 0)}
            </div>
          </div>
          <div className="bg-[#fafafa] border border-[#e5e5e5] rounded px-3 py-2">
            <div className="text-[10.5px] text-neutral-500">
              Variação ({firstPoint?.year}–{lastPoint?.year})
            </div>
            <div
              className={`font-mono-num text-base font-semibold mt-0.5 ${
                totalDeltaPct !== null && totalDeltaPct > 0
                  ? 'text-[#6b1024]'
                  : totalDeltaPct !== null && totalDeltaPct < 0
                    ? 'text-emerald-700'
                    : 'text-neutral-900'
              }`}
            >
              {totalDeltaPct !== null
                ? `${totalDeltaPct > 0 ? '+' : ''}${formatNumberBR(totalDeltaPct, 1)}%`
                : '—'}
            </div>
          </div>
        </div>
      )}

      {/* Full-height Recharts line plot */}
      <div className="flex-1 min-h-[260px] bg-white border border-[#e5e5e5] rounded-md p-3 sm:p-4 flex flex-col">
        {!hasAnyData ? (
          <div className="flex-1 flex flex-col items-center justify-center text-center gap-3">
            <p className="text-xs text-neutral-500">Nenhum dado carregado para este recorte ainda.</p>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="px-3.5 py-2 text-xs font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded transition-colors cursor-pointer"
            >
              Enviar CSV no Painel Admin
            </button>
          </div>
        ) : timeSeries.length >= 2 ? (
          <div className="flex-1 min-h-0 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 12, right: 20, left: -8, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#ececec" />
                <XAxis
                  dataKey="year"
                  tick={{ fontSize: 11, fill: '#525252' }}
                  tickLine={false}
                  axisLine={{ stroke: '#e0e0e0' }}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#737373' }}
                  tickLine={false}
                  axisLine={false}
                  width={48}
                />
                <Tooltip
                  formatter={(value: unknown) => [
                    formatNumberBR(Number(value), metricMode === 'rate' ? 2 : 0),
                    metricMode === 'rate' ? 'Taxa por 100 mil hab.' : 'Registros',
                  ]}
                  labelFormatter={(label) => `Ano ${label}`}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '4px',
                    border: '1px solid #e5e5e5',
                    padding: '8px 10px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey={metricMode === 'rate' ? 'rate' : 'count'}
                  stroke="#6b1024"
                  strokeWidth={2.4}
                  dot={{ r: 2, fill: '#6b1024', strokeWidth: 0 }}
                  activeDot={{ r: 5, fill: '#6b1024' }}
                  connectNulls
                />
                {activePoint && getVal(activePoint) !== null && (
                  <ReferenceDot
                    x={activePoint.year}
                    y={getVal(activePoint)!}
                    r={6}
                    fill="#1a0207"
                    stroke="#ffffff"
                    strokeWidth={2}
                  />
                )}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-center text-xs text-neutral-500 px-4">
            {timeSeries.length === 1
              ? `Apenas 1 ano disponível (${timeSeries[0].year}). Selecione outro recorte para visualizar a evolução histórica.`
              : 'Sem registros disponíveis para exibir a série histórica neste filtro.'}
          </div>
        )}
      </div>
    </div>
  );
}

interface RankingTabProps {
  rankingTitle: string;
  ranking: AggregatedPeriodMetric[];
  growthRanking: GrowthRankingItem[];
  growthBaseYear: number | null;
  selectedYear: number;
  periodLabel: string;
  periodWindow: PeriodWindow;
  metricMode: MetricMode;
  level: 'BR' | 'UF' | 'MUN';
  focusedCode: string | null;
  filtersSummary: string;
  onSelectItemAndViewMap: (item: { code: string; name: string }) => void;
}

export function RankingTab({
  rankingTitle,
  ranking,
  growthRanking,
  growthBaseYear,
  selectedYear,
  periodLabel,
  periodWindow,
  metricMode,
  level,
  focusedCode,
  filtersSummary,
  onSelectItemAndViewMap,
}: RankingTabProps) {
  const [rankingTab, setRankingTab] = useState<'top' | 'growth'>('top');
  const maxTopVal = Math.max(
    1,
    ...ranking.map((item) => getMetricValue(item, metricMode) ?? 0),
  );
  const maxAbsGrowth = Math.max(
    1,
    ...growthRanking.map((item) => Math.abs(item.deltaPct)),
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            {rankingTab === 'top'
              ? `Top 10 ${rankingTitle}`
              : `Maiores altas (${growthBaseYear ?? selectedYear - 5}–${selectedYear})`}
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            {periodLabel} · {filtersSummary}
          </p>
        </div>

        <div
          className="inline-flex items-center gap-0.5 p-0.5 bg-[#f0f0f0] rounded border border-[#e0e0e0] shrink-0"
          role="tablist"
          aria-label="Tipo de ranking"
        >
          <button
            type="button"
            role="tab"
            aria-selected={rankingTab === 'top'}
            onClick={() => setRankingTab('top')}
            className={`px-3 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              rankingTab === 'top'
                ? 'bg-[#6b1024] text-white'
                : 'text-neutral-700 hover:text-neutral-900'
            }`}
          >
            Top 10
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rankingTab === 'growth'}
            onClick={() => setRankingTab('growth')}
            className={`px-3 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              rankingTab === 'growth'
                ? 'bg-[#6b1024] text-white'
                : 'text-neutral-700 hover:text-neutral-900'
            }`}
          >
            Altas (5 anos)
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto bg-white border border-[#e5e5e5] rounded-md p-3 sm:p-4">
        {rankingTab === 'top' ? (
          ranking.length > 0 ? (
            <ol className="space-y-1.5">
              {ranking.map((item, idx) => {
                const val = getMetricValue(item, metricMode) ?? 0;
                const widthPct = Math.max(2, (val / maxTopVal) * 100);
                const isSelected = focusedCode === item.code;
                return (
                  <li key={item.code}>
                    <button
                      type="button"
                      onClick={() => onSelectItemAndViewMap(item)}
                      className={`w-full grid grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 rounded text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#f3e5e8]' : 'hover:bg-[#f6f6f6]'
                      }`}
                      title="Clique para destacar no mapa"
                    >
                      <span className="truncate text-[12.5px]">
                        <span className="font-mono-num text-neutral-400 mr-2 inline-block w-5 text-right">
                          {idx + 1}.
                        </span>
                        <span className="font-medium text-neutral-900">{item.name}</span>
                      </span>
                      <span className="hidden sm:block h-2.5 bg-[#f0ecee] rounded-[2px] overflow-hidden">
                        <span
                          className="block h-full bg-[#6b1024] rounded-[2px] transition-all duration-200"
                          style={{ width: `${widthPct}%` }}
                        />
                      </span>
                      <span className="font-mono-num text-[12px] font-semibold text-neutral-800 whitespace-nowrap text-right min-w-[76px]">
                        {metricMode === 'rate'
                          ? `${formatNumberBR(val, 2)} /100k`
                          : formatNumberBR(val, periodWindow > 1 ? 1 : 0)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="text-xs text-neutral-500 text-center py-10">
              Nenhum {level === 'BR' ? 'estado' : 'município'} corresponde a este filtro.
            </p>
          )
        ) : growthRanking.length > 0 ? (
          <>
            <ol className="space-y-1.5">
              {growthRanking.map((item, idx) => {
                const widthPct = Math.max(2, (Math.abs(item.deltaPct) / maxAbsGrowth) * 100);
                const isSelected = focusedCode === item.code;
                return (
                  <li key={item.code}>
                    <button
                      type="button"
                      onClick={() => onSelectItemAndViewMap(item)}
                      className={`w-full grid grid-cols-[minmax(0,220px)_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 rounded text-left transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#f3e5e8]' : 'hover:bg-[#f6f6f6]'
                      }`}
                      title={`${formatNumberBR(item.baseValue, metricMode === 'rate' ? 1 : 0)} em ${item.baseYear} → ${formatNumberBR(item.endValue, metricMode === 'rate' ? 1 : 0)} em ${item.endYear} — clique para destacar no mapa`}
                    >
                      <span className="truncate text-[12.5px]">
                        <span className="font-mono-num text-neutral-400 mr-2 inline-block w-5 text-right">
                          {idx + 1}.
                        </span>
                        <span className="font-medium text-neutral-900">{item.name}</span>
                      </span>
                      <span className="hidden sm:block h-2.5 bg-[#f0ecee] rounded-[2px] overflow-hidden">
                        <span
                          className={`block h-full rounded-[2px] transition-all duration-200 ${
                            item.deltaPct > 0
                              ? 'bg-[#6b1024]'
                              : item.deltaPct < 0
                                ? 'bg-emerald-600'
                                : 'bg-neutral-400'
                          }`}
                          style={{ width: `${widthPct}%` }}
                        />
                      </span>
                      <span
                        className={`font-mono-num text-[12px] font-semibold whitespace-nowrap text-right min-w-[76px] ${
                          item.deltaPct > 0
                            ? 'text-[#6b1024]'
                            : item.deltaPct < 0
                              ? 'text-emerald-700'
                              : 'text-neutral-600'
                        }`}
                      >
                        {item.deltaPct > 0 ? '+' : ''}
                        {formatNumberBR(item.deltaPct, 0)}%
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="mt-3 pt-2.5 border-t border-[#ececec] text-[11px] text-neutral-500 text-center">
              Base mínima: {level === 'BR' ? 5 : 3} registros em {growthBaseYear}. Clique em um item
              para abri-lo no mapa.
            </p>
          </>
        ) : (
          <p className="text-xs text-neutral-500 text-center py-10">
            Requer pelo menos 2 anos com base mínima de registros dentro deste filtro.
          </p>
        )}
      </div>
    </div>
  );
}

interface PontoCegoTabProps {
  scopeTitle: string;
  periodLabel: string;
  periodWindow: PeriodWindow;
  summary: {
    totalCount: number;
    population: number;
    rate: number | null;
    pontoCego: PontoCegoMetrics;
  };
  benchmarkUf: { label: string; rate: number | null } | null;
  benchmarkBr: { label: string; rate: number | null } | null;
  canPinFocused: boolean;
  onPinFocused?: () => void;
  hasAnyData: boolean;
}

export function PontoCegoTab({
  scopeTitle,
  periodLabel,
  periodWindow,
  summary,
  benchmarkUf,
  benchmarkBr,
  canPinFocused,
  onPinFocused,
  hasAnyData,
}: PontoCegoTabProps) {
  const pcTier = getPontoCegoTier(summary.pontoCego.compositePct);
  const deltaUf = benchmarkUf ? formatDeltaPercent(summary.rate, benchmarkUf.rate) : null;
  const deltaBr = benchmarkBr ? formatDeltaPercent(summary.rate, benchmarkBr.rate) : null;

  const pcRows = [
    {
      label: 'Raça/Cor',
      pct: summary.pontoCego.racialPct,
      missing: summary.pontoCego.racialMissing,
      desc: 'Registros com campo nulo ou ignorado',
    },
    {
      label: 'Estado Civil',
      pct: summary.pontoCego.estcivPct,
      missing: summary.pontoCego.estcivMissing,
      desc: 'Registros sem estado civil declarado',
    },
    {
      label: 'Local de Ocorrência',
      pct: summary.pontoCego.lococorPct,
      missing: summary.pontoCego.lococorMissing,
      desc: 'Registros sem local especificado',
    },
    {
      label: 'Escolaridade',
      pct: summary.pontoCego.escPct,
      missing: summary.pontoCego.escMissing,
      desc: 'Registros sem escolaridade preenchida',
    },
  ].filter((r) => r.pct !== null);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Índice de Ponto Cego — {scopeTitle}
          </h2>
          <p className="text-[11px] text-neutral-500 mt-0.5">
            Completude do preenchimento oficial (campos ignorados ou nulos) · {periodLabel}
          </p>
        </div>
        {canPinFocused && onPinFocused && (
          <button
            type="button"
            onClick={onPinFocused}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium text-[#6b1024] hover:bg-[#faf4f5] border border-[#e5c6cd] rounded transition-colors cursor-pointer shrink-0"
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            <span>Fixar no comparador</span>
          </button>
        )}
      </div>

      {!hasAnyData || summary.pontoCego.compositePct === null ? (
        <div className="flex-1 flex items-center justify-center bg-white border border-dashed border-[#dedede] rounded-md p-6 text-xs text-neutral-500 text-center">
          Sem base suficiente para calcular o Índice de Ponto Cego neste recorte.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] gap-3 items-stretch">
          {/* Left summary block */}
          <div className="bg-white border border-[#e5e5e5] rounded-md p-4 flex flex-col justify-between gap-4">
            <div className="text-center pt-1">
              <div className="text-[11px] text-neutral-500 mb-1">Índice composto</div>
              <div className={`font-mono-num text-4xl font-semibold ${pcTier.textClass}`}>
                {formatNumberBR(summary.pontoCego.compositePct, 1)}%
              </div>
              <div className={`text-xs font-medium mt-1 ${pcTier.textClass}`}>
                Sub-registro {pcTier.label.toLowerCase()}
              </div>
            </div>

            <div className="pt-3 border-t border-[#efefef] space-y-1.5 text-[12px] text-neutral-700">
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">
                  {periodWindow > 1 ? 'Média anual' : 'Registros no ano'}
                </span>
                <span className="font-mono-num font-semibold text-neutral-900">
                  {formatNumberBR(summary.totalCount, periodWindow > 1 ? 1 : 0)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">População</span>
                <span className="font-mono-num font-semibold text-neutral-900">
                  {summary.population > 0 ? formatNumberBR(summary.population, 0) : '—'}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-neutral-500">Taxa / 100 mil</span>
                <span className="font-mono-num font-semibold text-[#6b1024]">
                  {summary.rate !== null ? formatNumberBR(summary.rate, 2) : '—'}
                </span>
              </div>
              {(deltaUf || deltaBr) && (
                <div className="pt-2 mt-1 border-t border-[#efefef] text-[11px] space-y-1">
                  {deltaUf && benchmarkUf && (
                    <div className="flex justify-between gap-2">
                      <span className="text-neutral-500">vs. média {benchmarkUf.label}</span>
                      <span
                        className={
                          deltaUf.direction === 'up'
                            ? 'font-semibold text-[#6b1024]'
                            : deltaUf.direction === 'down'
                              ? 'font-semibold text-emerald-700'
                              : 'text-neutral-700'
                        }
                      >
                        {deltaUf.text}
                      </span>
                    </div>
                  )}
                  {deltaBr && benchmarkBr && (
                    <div className="flex justify-between gap-2">
                      <span className="text-neutral-500">vs. média {benchmarkBr.label}</span>
                      <span
                        className={
                          deltaBr.direction === 'up'
                            ? 'font-semibold text-[#6b1024]'
                            : deltaBr.direction === 'down'
                              ? 'font-semibold text-emerald-700'
                              : 'text-neutral-700'
                        }
                      >
                        {deltaBr.text}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right breakdown bars */}
          <div className="bg-white border border-[#e5e5e5] rounded-md p-4 sm:p-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              {pcRows.map((row) => {
                const tier = getPontoCegoTier(row.pct);
                const widthPct = Math.min(100, Math.max(0, row.pct ?? 0));
                return (
                  <div key={row.label}>
                    <div className="flex items-baseline justify-between gap-3 mb-1">
                      <div>
                        <span className="text-[13px] font-semibold text-neutral-900">
                          {row.label}
                        </span>
                        <span className="text-[11px] text-neutral-500 ml-2 hidden sm:inline">
                          {row.desc}
                        </span>
                      </div>
                      <span className="font-mono-num text-[12.5px] text-neutral-800 font-semibold whitespace-nowrap">
                        {formatNumberBR(row.pct, 1)}%{' '}
                        <span className="text-neutral-400 font-normal text-[11px]">
                          ({formatNumberBR(row.missing, 0)} de{' '}
                          {formatNumberBR(summary.pontoCego.rawTotal, 0)})
                        </span>
                      </span>
                    </div>
                    <div className="h-2.5 w-full bg-[#ececec] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${tier.barClass}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="pt-3 border-t border-[#efefef] text-[11px] text-neutral-500 leading-relaxed">
              Média de omissão sobre{' '}
              <strong className="font-mono-num text-neutral-700">
                {formatNumberBR(summary.pontoCego.rawTotal, 0)}
              </strong>{' '}
              óbitos no período ({periodLabel}). Faixas: Baixo (até 2%), Moderado (2–6%), Alto
              (6–12%), Crítico (acima de 12%).
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

interface ObservacoesTabProps {
  selectedYear: number;
  preliminaryYears: number[];
  populationSourceNote: string;
}

export function ObservacoesTab({
  selectedYear,
  preliminaryYears,
  populationSourceNote,
}: ObservacoesTabProps) {
  const isPreliminary = preliminaryYears.includes(selectedYear);

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
      <div className="shrink-0">
        <h2 className="font-display text-base font-semibold text-neutral-900">
          Observações e Fontes
        </h2>
        <p className="text-[11px] text-neutral-500 mt-0.5">
          Notas técnicas aplicáveis à leitura dos dados exibidos no painel
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {isPreliminary && (
          <div className="bg-[#faf4f5] border border-[#e5c6cd] rounded-md p-4 text-xs text-neutral-700 leading-relaxed">
            <h3 className="font-display text-[13px] font-semibold text-[#6b1024] mb-1">
              Ano {selectedYear} (preliminar)
            </h3>
            <p>
              Dados marcados como preliminares; podem sofrer revisões em atualizações posteriores
              publicadas pelo DATASUS.
            </p>
          </div>
        )}

        <div className="bg-white border border-[#e5e5e5] rounded-md p-4 text-xs text-neutral-700 leading-relaxed">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900 mb-1">
            CID-10 (X60 a X84)
          </h3>
          <p>
            Contempla óbitos por lesões autoprovocadas intencionalmente. Pode haver subnotificação ou
            reclassificação como causas de intenção indeterminada.
          </p>
        </div>

        <div className="bg-white border border-[#e5e5e5] rounded-md p-4 text-xs text-neutral-700 leading-relaxed">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900 mb-1">
            Raça/Cor
          </h3>
          <p>
            Variável registrada de forma padronizada a partir do ano 2000; antes disso, o valor
            padrão costuma aparecer como Nulo/Ignorado.
          </p>
        </div>

        <div className="bg-white border border-[#e5e5e5] rounded-md p-4 text-xs text-neutral-700 leading-relaxed">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900 mb-1">
            População Total
          </h3>
          <p>{populationSourceNote}</p>
        </div>
      </div>

      <div className="bg-[#fafafa] border border-[#e5e5e5] rounded-md p-4 text-xs text-neutral-700 flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-display text-[13px] font-semibold text-neutral-900 mr-2">
            Fontes oficiais:
          </span>
          <span className="font-medium text-emerald-700">
            SIM/DATASUS · Base dos Dados · IBGE
          </span>
        </div>
        <span className="text-[11px] text-neutral-500">
          Municípios ligados pela chave oficial de 6 dígitos (padrão DATASUS)
        </span>
      </div>
    </div>
  );
}

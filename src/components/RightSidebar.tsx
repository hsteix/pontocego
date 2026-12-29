import { useState } from 'react';
import {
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
  formatDeltaPercent,
  formatNumberBR,
  getPontoCegoTier,
  PontoCegoMetrics,
  TimeSeriesPoint,
} from '../lib/aggregation';
import { MetricMode, PeriodWindow } from '../types/data';

interface RightSidebarProps {
  scopeTitle: string;
  periodLabel: string;
  periodWindow: PeriodWindow;
  selectedYear: number;
  metricMode: MetricMode;
  summary: {
    totalCount: number;
    population: number;
    rate: number | null;
    isEstimated?: boolean;
    pontoCego: PontoCegoMetrics;
  };
  benchmarkUf: { label: string; rate: number | null } | null;
  benchmarkBr: { label: string; rate: number | null } | null;
  timeSeries: TimeSeriesPoint[];
canPinFocused: boolean;
  highlightPulse?: boolean;
  onPinFocused?: () => void;
  hasAnyData: boolean;
  hasDemographicFilter?: boolean;
}

export function RightSidebar({
  scopeTitle,
  periodLabel,
  periodWindow,
  selectedYear,
  metricMode,
  summary,
  benchmarkUf,
  benchmarkBr,
  timeSeries,
  canPinFocused,
highlightPulse = false,
  onPinFocused,
  hasAnyData,
  hasDemographicFilter = false,
}: RightSidebarProps) {
  const [showPcDetails, setShowPcDetails] = useState(false);
  const deltaUf = benchmarkUf ? formatDeltaPercent(summary.rate, benchmarkUf.rate) : null;
  const deltaBr = benchmarkBr ? formatDeltaPercent(summary.rate, benchmarkBr.rate) : null;

  const activePoint = timeSeries.find((p) => p.year === selectedYear);
  const pc = summary.pontoCego;
  const primaryPct = pc.hasExactLacuna && pc.lacunaPct !== null ? pc.lacunaPct : pc.compositePct;
  const pcTier = getPontoCegoTier(primaryPct);
  const showPontoCegoCard = hasAnyData && (primaryPct !== null || pc.hasIntencaoIndet);

  const pcRows = [
    {
      label: 'Raça/Cor',
      pct: pc.racialPct,
      missing: pc.racialMissing,
    },
    {
      label: 'Estado Civil',
      pct: pc.estcivPct,
      missing: pc.estcivMissing,
    },
    {
      label: 'Local',
      pct: pc.lococorPct,
      missing: pc.lococorMissing,
    },
    {
      label: 'Escolaridade',
      pct: pc.escPct,
      missing: pc.escMissing,
    },
  ].filter((r) => r.pct !== null);

  return (
    <aside className="flex flex-col gap-2 w-full max-w-full min-w-0 min-h-0 lg:h-full lg:overflow-y-auto overflow-x-hidden">
      {/* Card 1: Dados Totais + Benchmark automático */}
      <section
        className={`shrink-0 min-w-0 overflow-hidden bg-[#fafafa] border rounded-md p-2.5 transition-colors duration-300 ${
          highlightPulse ? 'border-[#6b1024] ring-2 ring-inset ring-[#e5c6cd]' : 'border-[#e5e5e5]'
        }`}
      >
        <div className="text-center mb-1.5">
          <h2 className="font-display text-[12px] font-semibold text-neutral-800 leading-tight">
            Dados Totais
          </h2>
          <p className="text-[10px] text-neutral-500 mt-0.5 truncate">
            {scopeTitle} · {periodLabel}
          </p>
        </div>

        {hasAnyData && (summary.totalCount > 0 || summary.population > 0) ? (
          <div className="space-y-0.5 text-[11.5px] text-neutral-700">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-neutral-500">
                {periodWindow > 1 ? 'Média anual' : 'Total no ano'}
              </span>
              <strong className="font-semibold text-neutral-900 font-mono-num">
                {formatNumberBR(summary.totalCount, periodWindow > 1 ? 1 : 0)}
              </strong>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-neutral-500">População</span>
              <strong className="font-semibold text-neutral-900 font-mono-num">
                {summary.population > 0 ? formatNumberBR(summary.population, 0) : '—'}
              </strong>
            </div>
<div className="flex items-baseline justify-between gap-2">
              <span className="text-neutral-500">Taxa / 100 mil</span>
              <strong className="font-semibold text-[#6b1024] font-mono-num">
                {summary.rate !== null ? formatNumberBR(summary.rate, 2) : '—'}
              </strong>
            </div>

            {hasDemographicFilter && metricMode === 'rate' && (
              <p className="mt-1 px-1.5 py-1 bg-amber-50 border border-amber-200 rounded text-[9.5px] text-amber-900 leading-tight">
                Taxa calculada sobre a <strong>população total</strong> do território (sem
                denominador específico do subgrupo).
              </p>
            )}

            {summary.isEstimated && (
              <p className="mt-1 px-1.5 py-1 bg-[#faf4f5] border border-[#e5c6cd] rounded text-[9.5px] text-[#6b1024] leading-tight">
                Estimativa proporcional — combinação de filtros sem cruzamento direto nos microdados.
              </p>
            )}

            {(deltaUf || deltaBr) && (
              <div className="pt-1 mt-1 border-t border-[#e8e8e8] text-[10px] text-neutral-600 space-y-0.5">
                {deltaUf && benchmarkUf && (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate">
                      vs. {benchmarkUf.label} ({formatNumberBR(benchmarkUf.rate, 1)})
                    </span>
                    <span
                      className={`whitespace-nowrap shrink-0 ${
                        deltaUf.direction === 'up'
                          ? 'font-semibold text-[#6b1024]'
                          : deltaUf.direction === 'down'
                            ? 'font-semibold text-emerald-700'
                            : 'font-medium text-neutral-700'
                      }`}
                    >
                      {deltaUf.text}
                    </span>
                  </div>
                )}
                {deltaBr && benchmarkBr && (
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate">
                      vs. {benchmarkBr.label} ({formatNumberBR(benchmarkBr.rate, 1)})
                    </span>
                    <span
                      className={`whitespace-nowrap shrink-0 ${
                        deltaBr.direction === 'up'
                          ? 'font-semibold text-[#6b1024]'
                          : deltaBr.direction === 'down'
                            ? 'font-semibold text-emerald-700'
                            : 'font-medium text-neutral-700'
                      }`}
                    >
                      {deltaBr.text}
                    </span>
                  </div>
                )}
              </div>
            )}

            {canPinFocused && onPinFocused && (
              <div className="pt-1.5 text-center">
                <button
                  type="button"
                  onClick={onPinFocused}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[10.5px] font-medium text-[#6b1024] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded transition-colors cursor-pointer"
                >
                  <ArrowRightLeft className="w-3 h-3" />
                  <span>Fixar no comparador</span>
                </button>
              </div>
            )}
          </div>
) : (
          <div className="text-center py-2">
            <p className="text-[11px] text-neutral-500 leading-snug">
              Nenhum dado disponível para este recorte.
            </p>
          </div>
        )}
      </section>

      {/* Card 2: Índice de Ponto Cego (Romero & Cunha) + Intenção Indeterminada (Y10–Y34) */}
      {showPontoCegoCard && (
        <section className="shrink-0 min-w-0 overflow-hidden bg-[#fafafa] border border-[#e5e5e5] rounded-md p-2.5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <h2 className="font-display text-[12px] font-semibold text-neutral-800 leading-tight truncate">
              Índice de Ponto Cego
            </h2>
            <span
              className={`px-1.5 py-0.5 text-[9.5px] font-semibold border rounded leading-none whitespace-nowrap shrink-0 ${pcTier.badgeClass}`}
              title="Escala de Romero & Cunha: Excelente (<5%), Bom (5–10%), Regular (10–20%), Ruim (20–50%), Muito Ruim (>50%)"
            >
              {pcTier.label}
            </span>
          </div>

          {primaryPct !== null && (
            <div className="mb-1.5 pb-1.5 border-b border-[#ececec]">
              <div className="flex items-baseline justify-between gap-2 min-w-0">
                <span className={`font-mono-num text-xl font-bold leading-none shrink-0 ${pcTier.textClass}`}>
                  {formatNumberBR(primaryPct, 1)}%
                </span>
                <span className="text-[9.5px] text-neutral-500 text-right leading-tight truncate">
                  {pc.hasExactLacuna ? (
                    <>
                      <strong className="font-mono-num text-neutral-700">
                        {formatNumberBR(pc.obitosComLacuna, 0)}
                      </strong>{' '}
                      de{' '}
                      <span className="font-mono-num">
                        {formatNumberBR(pc.lacunaDenom, 0)}
                      </span>{' '}
                      c/ ≥1 lacuna
                    </>
                  ) : (
                    <>média dos 4 campos</>
                  )}
                </span>
              </div>
              {pc.hasExactLacuna &&
                pc.lacunaCoveragePct !== null &&
                pc.lacunaCoveragePct < 99.5 && (
                  <div className="text-[9px] text-amber-700 mt-0.5 font-medium">
                    Cobertura: {formatNumberBR(pc.lacunaCoveragePct, 1)}% dos óbitos
                  </div>
                )}
            </div>
          )}

          {pcRows.length > 0 && (
            <div>
              <div className="flex items-center justify-between gap-2 text-[10px] mb-1">
                <span className="text-neutral-600 truncate">
                  {pc.worstField ? (
                    <>
                      Maior lacuna:{' '}
                      <strong className="text-[#4a0616]">
                        {pc.worstField.label} ({formatNumberBR(pc.worstField.pct, 1)}%)
                      </strong>
                    </>
                  ) : (
                    'Sem lacunas críticas'
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPcDetails((v) => !v)}
                  className="text-[#6b1024] font-medium hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {showPcDetails ? 'Ocultar' : 'Detalhar'}
                </button>
              </div>

              {showPcDetails && (
                <div className="space-y-1">
              {pcRows.map((row) => {
                const tier = getPontoCegoTier(row.pct);
                const widthPct = Math.min(100, Math.max(0, row.pct ?? 0));
                const isWorst = pc.worstField?.label === row.label;
                return (
                  <div
                    key={row.label}
                    className={`text-[10px] rounded px-1.5 py-0.5 ${
                      isWorst
                        ? 'bg-[#faf4f5] border border-[#e5c6cd]'
                        : 'border border-transparent'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-1.5 mb-0.5">
                      <span
                        className={`truncate flex items-center gap-1 ${
                          isWorst ? 'text-[#4a0616] font-semibold' : 'text-neutral-700 font-medium'
                        }`}
                      >
                        <span>{row.label}</span>
                        {isWorst && (
                          <span className="text-[8.5px] uppercase tracking-wide font-bold text-[#6b1024]">
                            · pior
                          </span>
                        )}
                      </span>
                      <span
                        className={`font-mono-num whitespace-nowrap shrink-0 ${
                          isWorst ? 'text-[#4a0616] font-semibold' : 'text-neutral-600'
                        }`}
                      >
                        {formatNumberBR(row.pct, 1)}%{' '}
                        <span className={isWorst ? 'text-[#8c4353] font-normal' : 'text-neutral-400'}>
                          ({formatNumberBR(row.missing, 0)})
                        </span>
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-[#e8e8e8] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${tier.barClass}`}
                        style={{ width: `${widthPct}%` }}
                      />
                    </div>
                  </div>
                );
})}
                </div>
              )}
            </div>
          )}

          {/* Sub-bloco: Intenção Indeterminada (Y10–Y34) */}
          <div className="mt-2 pt-2 border-t border-[#e5e5e5]">
            <div className="flex items-baseline justify-between gap-2 mb-0.5">
              <h3 className="font-display text-[11px] font-semibold text-neutral-800 leading-tight">
                Intenção Indeterminada (Y10–Y34)
              </h3>
              {pc.hasIntencaoIndet && pc.subnotificacaoPct !== null && (
                <span className="font-mono-num text-[11.5px] font-bold text-[#6b1024] whitespace-nowrap shrink-0">
                  {formatNumberBR(pc.subnotificacaoPct, 1)}%
                </span>
              )}
            </div>

            {pc.hasIntencaoIndet ? (
              <>
                <div className="flex items-baseline justify-between gap-2 text-[10px] text-neutral-600 mb-1">
                  <span>
                    Volume:{' '}
                    <strong className="font-mono-num text-neutral-900">
                      {formatNumberBR(pc.intencaoIndeterminada, 0)}
                    </strong>{' '}
                    óbitos
                  </span>
                  <span
                    className="text-[9.5px] text-neutral-500 whitespace-nowrap"
                    title="Y10–Y34 dividido pela soma de X60–X84 + Y10–Y34"
                  >
                    Y10–Y34 / (X+Y)
                  </span>
                </div>
                {pc.subnotificacaoPct !== null && (
                  <div className="h-1.5 w-full bg-[#e8e8e8] rounded-full overflow-hidden mb-1">
                    <div
                      className="h-full rounded-full bg-[#6b1024] transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(0, pc.subnotificacaoPct))}%` }}
                    />
                  </div>
                )}
                <p className="text-[9.5px] text-neutral-500 leading-tight">
                  Indicador de possível subclassificação de X60–X84 (
                  <span className="font-mono-num">{formatNumberBR(pc.intencaoDenom, 0)}</span>{' '}
                  X60–X84).
                </p>
              </>
            ) : (
              <p className="text-[9.5px] text-neutral-500 leading-tight">
                Aguardando coluna <span className="font-mono-num">Intencao_Indeterminada</span> no
                CSV.
              </p>
            )}
          </div>
        </section>
      )}

      {/* Card 3: Série Histórica (expands to fill remaining sidebar height without scrollbar oscillation) */}
      <section className="flex-1 min-h-[140px] min-w-0 flex flex-col overflow-hidden bg-[#fafafa] border border-[#e5e5e5] rounded-md p-2.5">
        <div className="text-center mb-1 shrink-0">
          <h2 className="font-display text-[12px] font-semibold text-neutral-800 leading-tight">
            Série Histórica
          </h2>
          <p className="text-[10.5px] text-neutral-500 mt-0.5 truncate">
            {scopeTitle} · {metricMode === 'rate' ? 'Taxa/100 mil' : 'Absoluto'}
          </p>
        </div>

        {timeSeries.length >= 2 ? (
          <div className="relative flex-1 min-h-[100px] w-full min-w-0 overflow-hidden">
            <div className="absolute inset-0">
              <ResponsiveContainer width="100%" height="100%" minWidth={0} debounce={60}>
                <LineChart data={timeSeries} margin={{ top: 6, right: 8, left: -18, bottom: 0 }}>
                  <XAxis
                    dataKey="year"
                    tick={{ fontSize: 10, fill: '#737373' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e5e5e5' }}
                  />
                  <YAxis
                    tick={{ fontSize: 10, fill: '#737373' }}
                    tickLine={false}
                    axisLine={false}
                    width={42}
                  />
                  <Tooltip
                    formatter={(value: unknown) => [
                      formatNumberBR(Number(value), metricMode === 'rate' ? 2 : 0),
                      metricMode === 'rate' ? 'Taxa/100 mil' : 'Registros',
                    ]}
                    labelFormatter={(label) => `Ano ${label}`}
                    wrapperStyle={{ pointerEvents: 'none', zIndex: 20 }}
                    contentStyle={{
                      fontSize: '11px',
                      borderRadius: '4px',
                      border: '1px solid #e5e5e5',
                      padding: '6px 8px',
                    }}
                  />
                  <Line
                    type="monotone"
                    dataKey={metricMode === 'rate' ? 'rate' : 'count'}
                    stroke="#6b1024"
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, fill: '#6b1024' }}
                    isAnimationActive={false}
                    connectNulls
                  />
                  {activePoint &&
                    (metricMode === 'rate'
                      ? typeof activePoint.rate === 'number'
                      : typeof activePoint.count === 'number') && (
                      <ReferenceDot
                        x={activePoint.year}
                        y={metricMode === 'rate' ? activePoint.rate! : activePoint.count}
                        r={4}
                        fill="#1a0207"
                        stroke="#ffffff"
                        strokeWidth={1.5}
                      />
                    )}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-center text-[11px] text-neutral-500 px-2">
            {timeSeries.length === 1
              ? `Apenas 1 ano disponível (${timeSeries[0].year}).`
              : 'Sem série histórica para este recorte.'}
          </div>
        )}
      </section>
    </aside>
  );
}

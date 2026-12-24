import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download } from 'lucide-react';
import { formatNumberBR, YearMonthRow } from '../lib/aggregation';
import { exportSeasonalityPng } from '../lib/exportUtils';
import { MONTH_LABELS } from '../types/data';

interface SeasonalityChartProps {
  months: Record<string, number>;
  heatmapRows: YearMonthRow[];
  scopeTitle: string;
  periodLabel: string;
  filtersSummary: string;
  fillHeight?: boolean;
}

const HEAT_STOPS = ['#f5f0f1', '#e4c2c9', '#be6d7e', '#8c263c', '#5a091b', '#1a0207'];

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
  periodLabel,
  filtersSummary,
  fillHeight = false,
}: SeasonalityChartProps) {
  const [viewMode, setViewMode] = useState<'bar' | 'heatmap'>('bar');
  const [showAllYears, setShowAllYears] = useState(false);
  const [hoveredCell, setHoveredCell] = useState<{
    year: number;
    monthLabel: string;
    value: number;
    yearTotal: number;
    x: number;
    y: number;
  } | null>(null);

  const barData = useMemo(
    () =>
      MONTH_LABELS.map((label, idx) => {
        const key = String(idx + 1).padStart(2, '0');
        return {
          month: label,
          value: months[key] ?? 0,
        };
      }),
    [months],
  );

  const totalBar = useMemo(() => barData.reduce((acc, d) => acc + d.value, 0), [barData]);
  const peakBar = useMemo(() => {
    if (totalBar <= 0) return null;
    return barData.reduce((best, cur) => (cur.value > best.value ? cur : best), barData[0]);
  }, [barData, totalBar]);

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

  const hasMonthlyData = totalBar > 0 || heatmapRows.length > 0;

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
            Sazonalidade (Mês da Ocorrência)
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            {scopeTitle} · {viewMode === 'bar' ? periodLabel : 'Série anual × mês (todos os registros)'}
            {viewMode === 'bar' && peakBar && (
              <>
                {' · '}
                <span className="text-neutral-700 font-medium">
                  Pico: {peakBar.month} ({formatNumberBR((peakBar.value / totalBar) * 100, 1)}%)
                </span>
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasMonthlyData && (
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
            </div>
          )}

          {hasMonthlyData && (
            <button
              type="button"
              onClick={() =>
                exportSeasonalityPng({
                  mode: viewMode,
                  title: scopeTitle,
                  periodLabel: viewMode === 'bar' ? periodLabel : 'Série histórica ano × mês',
                  months,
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

      {!hasMonthlyData ? (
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
              ? 'flex-1 min-h-[260px] flex flex-col bg-white border border-[#e5e5e5] rounded-md p-3 sm:p-4'
              : 'bg-white border border-[#e5e5e5] rounded p-3'
          }
        >
          {totalBar > 0 ? (
            <>
              <div className={fillHeight ? 'flex-1 min-h-0 w-full' : 'h-[205px] w-full'}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={barData} margin={{ top: 8, right: 8, left: -14, bottom: 0 }}>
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
                      formatter={(val: unknown) => {
                        const n = Number(val);
                        const pct = totalBar > 0 ? (n / totalBar) * 100 : 0;
                        return [
                          `${formatNumberBR(n, 0)} (${formatNumberBR(pct, 1)}%)`,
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
                      {barData.map((entry, idx) => (
                        <Cell
                          key={`bar-${idx}`}
                          fill={peakBar && entry.month === peakBar.month ? '#3d0613' : '#8c263c'}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className="mt-2 pt-2 border-t border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500">
                <span>
                  A barra mais escura destaca o mês de maior ocorrência no período selecionado.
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

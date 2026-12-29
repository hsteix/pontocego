import { useState } from 'react';
import {
  AggregatedPeriodMetric,
  formatNumberBR,
  getMetricValue,
  GrowthRankingItem,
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
  | 'determinantes'
  | 'metodologia';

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
import { useMemo, useState } from 'react';
import { formatNumberBR } from '../lib/aggregation';
import {
  BreakdownDimensionKey,
  ESC2010_OPTIONS,
  ESTCIV_OPTIONS,
  FAIXA_ETARIA_OPTIONS,
  FilterOption,
  GENERO_OPTIONS,
  LOCOCOR_OPTIONS,
  RACIAL_OPTIONS,
} from '../types/data';

interface DemographicProfileTabProps {
  optionCounts: Partial<Record<BreakdownDimensionKey, Record<string, number>>>;
  scopeTitle: string;
  periodLabel: string;
  selectedYear: number;
  fillHeight?: boolean;
}

interface DimensionConfig {
  key: BreakdownDimensionKey;
  title: string;
  options: FilterOption[];
  note?: string;
}

const DIMENSIONS: DimensionConfig[] = [
  { key: 'genero', title: 'Sexo', options: GENERO_OPTIONS },
  { key: 'faixaEtaria', title: 'Faixa Etária', options: FAIXA_ETARIA_OPTIONS },
  { key: 'racial', title: 'Raça / Cor', options: RACIAL_OPTIONS },
  { key: 'lococor', title: 'Local de Ocorrência', options: LOCOCOR_OPTIONS },
  { key: 'estciv', title: 'Estado Civil', options: ESTCIV_OPTIONS },
  { key: 'esc2010', title: 'Escolaridade', options: ESC2010_OPTIONS },
];

export function DemographicProfileTab({
  optionCounts,
  scopeTitle,
  periodLabel,
  selectedYear,
  fillHeight = false,
}: DemographicProfileTabProps) {
  const [excludeIgnored, setExcludeIgnored] = useState(false);

  const cards = useMemo(() => {
    return DIMENSIONS.map((dim) => {
      const counts = optionCounts[dim.key] || {};
      const allRows = dim.options
        .filter((opt) => opt.value !== 'Todas')
        .map((opt) => ({
          value: opt.value,
          label: opt.label,
          count: counts[opt.value] ?? 0,
          isIgnored: opt.value === 'Ignorado',
        }));

      const totalAll = allRows.reduce((acc, r) => acc + r.count, 0);
      const ignoredCount = allRows.find((r) => r.isIgnored)?.count ?? 0;
      const visibleRows = excludeIgnored
        ? allRows.filter((r) => !r.isIgnored)
        : allRows;
      const denom = visibleRows.reduce((acc, r) => acc + r.count, 0);

      const nonIgnoredRows = visibleRows.filter((r) => !r.isIgnored && r.count > 0);
      const leader =
        nonIgnoredRows.length > 0
          ? nonIgnoredRows.reduce((best, cur) => (cur.count > best.count ? cur : best))
          : null;

      return {
        ...dim,
        rows: visibleRows.map((r) => ({
          ...r,
          pct: denom > 0 ? (r.count / denom) * 100 : 0,
        })),
        totalAll,
        denom,
        ignoredCount,
        ignoredPct: totalAll > 0 ? (ignoredCount / totalAll) * 100 : 0,
        leader,
      };
    });
  }, [optionCounts, excludeIgnored]);

  const hasAnyProfileData = cards.some((c) => c.totalAll > 0);

  return (
    <section
      id="perfil"
      className={
        fillHeight
          ? 'flex-1 min-h-0 flex flex-col gap-3'
          : 'bg-[#fafafa] border border-[#e5e5e5] rounded-md p-4 sm:p-5 space-y-3'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Perfil Demográfico e Contextual
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            {scopeTitle} · {periodLabel} · Distribuição marginal por variável (SIM/DATASUS)
          </p>
        </div>

        <div
          className="inline-flex items-center bg-[#f0f0f0] p-0.5 rounded border border-[#e0e0e0]"
          role="group"
          aria-label="Exibição de registros ignorados ou nulos"
        >
          <button
            type="button"
            onClick={() => setExcludeIgnored(false)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              !excludeIgnored
                ? 'bg-[#6b1024] text-white'
                : 'text-neutral-700 hover:text-neutral-900'
            }`}
          >
            Com Nulo/Ignorado
          </button>
          <button
            type="button"
            onClick={() => setExcludeIgnored(true)}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              excludeIgnored
                ? 'bg-[#6b1024] text-white'
                : 'text-neutral-700 hover:text-neutral-900'
            }`}
          >
            Apenas preenchidos
          </button>
        </div>
      </div>

      {!hasAnyProfileData ? (
        <div className="flex-1 min-h-[220px] flex items-center justify-center text-center border border-dashed border-[#dedede] rounded-md bg-white px-4">
          <p className="text-xs text-neutral-500 max-w-md leading-relaxed">
            Sem desagregações demográficas disponíveis para este recorte.
          </p>
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto pr-0.5 grid grid-cols-1 xl:grid-cols-2 gap-3">
          {cards.map((card) => {
            const maxPct = Math.max(1, ...card.rows.map((r) => r.pct));
            return (
              <div
                key={card.key}
                className="bg-white border border-[#e5e5e5] rounded-md p-3.5 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-baseline justify-between gap-2 mb-2.5">
                    <h3 className="font-display text-[13px] font-semibold text-neutral-900">
                      {card.title}
                    </h3>
                    {card.leader ? (
                      <span className="text-[11px] text-neutral-600 truncate">
                        Predominante:{' '}
                        <strong className="text-[#4a0616]">{card.leader.label}</strong> (
                        {formatNumberBR(
                          card.denom > 0 ? (card.leader.count / card.denom) * 100 : 0,
                          1,
                        )}
                        %)
                      </span>
                    ) : (
                      <span className="text-[11px] text-neutral-400">Sem registros</span>
                    )}
                  </div>

                  {card.denom === 0 ? (
                    <p className="py-6 text-center text-xs text-neutral-400">
                      Sem registros preenchidos neste período.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {card.rows.map((row) => {
                        const isLeader = card.leader?.value === row.value;
                        const barWidth = row.count > 0 ? Math.max(2, (row.pct / maxPct) * 100) : 0;
                        return (
                          <div key={row.value} className="space-y-0.5">
                            <div className="flex items-center justify-between gap-2 text-[11.5px]">
                              <span
                                className={`truncate ${
                                  row.isIgnored
                                    ? 'text-neutral-500 italic'
                                    : isLeader
                                      ? 'font-semibold text-neutral-900'
                                      : 'text-neutral-700'
                                }`}
                              >
                                {row.label}
                              </span>
                              <span className="font-mono-num text-[11px] text-neutral-700 shrink-0">
                                {formatNumberBR(row.count, 0)}{' '}
                                <span className="text-neutral-400">
                                  ({formatNumberBR(row.pct, 1)}%)
                                </span>
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-[#f3f0f1] rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full transition-all duration-200 ${
                                  row.isIgnored
                                    ? 'bg-neutral-400'
                                    : isLeader
                                      ? 'bg-[#4a0616]'
                                      : 'bg-[#9b3d50]'
                                }`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="mt-2.5 pt-2 border-t border-[#f0f0f0] flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-neutral-500">
                  {card.key === 'racial' && selectedYear < 2000 ? (
                    <span className="text-amber-800">
                      Padronizada no SIM a partir de 2000.
                    </span>
                  ) : card.ignoredCount > 0 ? (
                    <span>
                      Lacuna (Nulo/Ign.):{' '}
                      <strong className="font-mono-num text-neutral-700">
                        {formatNumberBR(card.ignoredPct, 1)}%
                      </strong>
                    </span>
                  ) : (
                    <span>Sem lacunas registradas</span>
                  )}
                  <span className="font-mono-num text-neutral-600">
                    n = {formatNumberBR(card.denom, 0)}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
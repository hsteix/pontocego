import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Search, X } from 'lucide-react';
import {
  buildTimeSeries,
  computePontoCegoFromCounts,
  formatNumberBR,
  getPontoCegoTier,
} from '../lib/aggregation';
import {
  ComparatorItem,
  FilterState,
  LocalityRecord,
  MetricMode,
  UF_BY_CODE,
} from '../types/data';

interface ComparatorSectionProps {
  pinned: ComparatorItem[];
  onAdd: (item: ComparatorItem) => void;
  onRemove: (id: string) => void;
  brasilData: Record<number, Record<string, LocalityRecord>>;
  ufDataCache: Record<string, Record<number, Record<string, LocalityRecord>>>;
  availableYears: number[];
  selectedYear: number;
  filters: FilterState;
  metricMode: MetricMode;
municipalityDirectory: Array<{ code6: string; ufCode: string; name: string }>;
  onEnsureUfLoaded: (ufCode: string) => void;
  filtersSummary?: string;
  onResetFilters?: () => void;
}

const COMPARE_COLORS = ['#6b1024', '#1d4ed8', '#0f766e'];
const MAX_COMPARE = 3;

export function ComparatorSection({
  pinned,
  onAdd,
  onRemove,
  brasilData,
  ufDataCache,
  availableYears,
  selectedYear,
  filters,
  metricMode,
municipalityDirectory,
  onEnsureUfLoaded,
  filtersSummary,
  onResetFilters,
}: ComparatorSectionProps) {
  const [query, setQuery] = useState('');

  const searchResults = useMemo(() => {
    const q = query
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (!q) return [];

    const out: ComparatorItem[] = [];

    if ('brasil'.includes(q) || q === 'br') {
      out.push({
        id: 'br',
        level: 'BR',
        code: 'BR',
        name: 'Brasil',
        subtitle: 'Média nacional (27 UFs)',
      });
    }

    // Brazil states
    for (const [code, uf] of Object.entries(UF_BY_CODE)) {
      const normName = uf.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (normName.includes(q) || uf.sigla.toLowerCase() === q || code === q) {
        out.push({
          id: `uf:${code}`,
          level: 'UF',
          code,
          name: uf.name,
          subtitle: `Estado · ${uf.sigla}`,
        });
      }
    }

    // Municipalities from loaded cache + IBGE directory
    const seenMun = new Set<string>();
    for (const [ufCode, yrMap] of Object.entries(ufDataCache)) {
      for (const recMap of Object.values(yrMap)) {
        for (const [code6, rec] of Object.entries(recMap)) {
          if (seenMun.has(code6)) continue;
          const norm = (rec.name || '')
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .toLowerCase();
          if (norm.includes(q) || code6.startsWith(q)) {
            seenMun.add(code6);
            out.push({
              id: `mun:${ufCode}:${code6}`,
              level: 'MUN',
              code: code6,
              ufCode,
              name: rec.name || code6,
              subtitle: `${UF_BY_CODE[ufCode]?.sigla || ufCode} · IBGE ${code6}`,
            });
          }
          if (out.length >= 10) return out;
        }
      }
    }

    for (const m of municipalityDirectory) {
      if (seenMun.has(m.code6)) continue;
      const norm = m.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (norm.includes(q) || m.code6.startsWith(q)) {
        seenMun.add(m.code6);
        out.push({
          id: `mun:${m.ufCode}:${m.code6}`,
          level: 'MUN',
          code: m.code6,
          ufCode: m.ufCode,
          name: m.name,
          subtitle: `${UF_BY_CODE[m.ufCode]?.sigla || m.ufCode} · IBGE ${m.code6}`,
        });
        if (out.length >= 10) break;
      }
    }

    return out;
  }, [query, ufDataCache, municipalityDirectory]);

  const seriesByItem = useMemo(() => {
    return pinned.map((item) => {
      if (item.level === 'BR') {
        return buildTimeSeries(brasilData, availableYears, filters);
      }
      if (item.level === 'UF') {
        return buildTimeSeries(brasilData, availableYears, filters, item.code);
      }
      const ufYrMap = item.ufCode ? ufDataCache[item.ufCode] || {} : {};
      return buildTimeSeries(ufYrMap, availableYears, filters, item.code);
    });
  }, [pinned, brasilData, ufDataCache, availableYears, filters]);

  const mergedChartData = useMemo(() => {
    const yearsSet = new Set<number>();
    seriesByItem.forEach((s) => s.forEach((p) => yearsSet.add(p.year)));
    const years = Array.from(yearsSet).sort((a, b) => a - b);
    return years.map((yr) => {
      const row: Record<string, number | null> = { year: yr };
      pinned.forEach((item, idx) => {
        const pt = seriesByItem[idx].find((p) => p.year === yr);
        row[item.id] = pt ? (metricMode === 'rate' ? pt.rate : pt.count) : null;
      });
      return row;
    });
  }, [pinned, seriesByItem, metricMode]);

  const getBreakdownForYear = (item: ComparatorItem): LocalityRecord | undefined => {
    if (item.level === 'BR') {
      const statesMap = brasilData[selectedYear];
      if (!statesMap) return undefined;
      const sumRec: LocalityRecord = {
        name: 'Brasil',
        total: 0,
        population: 0,
        genero: {},
        racial: {},
        estciv: {},
        esc2010: {},
        lococor: {},
      };
for (const st of Object.values(statesMap)) {
        sumRec.total += st.total || 0;
        sumRec.population = (sumRec.population || 0) + (st.population || 0);
        if (st.obitosComLacuna !== undefined) {
          sumRec.obitosComLacuna = (sumRec.obitosComLacuna ?? 0) + st.obitosComLacuna;
          sumRec.lacunaDenom = (sumRec.lacunaDenom ?? 0) + (st.lacunaDenom ?? st.total ?? 0);
        }
        if (st.intencaoIndeterminada !== undefined) {
          sumRec.intencaoIndeterminada =
            (sumRec.intencaoIndeterminada ?? 0) + st.intencaoIndeterminada;
          sumRec.intencaoDenom = (sumRec.intencaoDenom ?? 0) + (st.intencaoDenom ?? st.total ?? 0);
        }
        for (const k of ['genero', 'racial', 'estciv', 'esc2010', 'lococor'] as const) {
          const src = st[k];
          if (!src) continue;
          const dst = sumRec[k]!;
          for (const [cat, v] of Object.entries(src)) {
            dst[cat] = (dst[cat] ?? 0) + (v || 0);
          }
        }
      }
      return sumRec;
    }
    return item.level === 'UF'
      ? brasilData[selectedYear]?.[item.code]
      : item.ufCode
        ? ufDataCache[item.ufCode]?.[selectedYear]?.[item.code]
        : undefined;
  };

  // Suggest one-click state & national benchmarks based on first pinned municipality/state
  const firstMun = pinned.find((p) => p.level === 'MUN' && p.ufCode);
  const suggestedUf =
    firstMun?.ufCode && UF_BY_CODE[firstMun.ufCode]
      ? {
          id: `uf:${firstMun.ufCode}`,
          level: 'UF' as const,
          code: firstMun.ufCode,
          name: UF_BY_CODE[firstMun.ufCode].name,
          subtitle: `Estado · ${UF_BY_CODE[firstMun.ufCode].sigla}`,
        }
      : null;

  const canAddUfPreset =
    pinned.length < MAX_COMPARE &&
    suggestedUf !== null &&
    !pinned.some((p) => p.id === suggestedUf.id);

  const canAddBrPreset =
    pinned.length < MAX_COMPARE && !pinned.some((p) => p.id === 'br');

  return (
    <section
      id="comparador"
      className="bg-[#fafafa] border border-[#e5e5e5] rounded-md p-4 sm:p-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
        <div>
          <h2 className="font-display text-base font-semibold text-neutral-900">
            Comparador de Localidades
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Compare até 3 localidades (municípios, estados ou a média do Brasil) no mesmo gráfico
            histórico.
          </p>
        </div>

        {/* Search & add locality */}
        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              pinned.length >= MAX_COMPARE
                ? `Limite de ${MAX_COMPARE} atingido`
                : 'Buscar Brasil, UF ou município...'
            }
            disabled={pinned.length >= MAX_COMPARE}
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#d9d9d9] rounded text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#6b1024] focus:border-transparent disabled:bg-neutral-100"
          />
          {query && searchResults.length > 0 && pinned.length < MAX_COMPARE && (
            <div className="absolute left-0 right-0 top-full mt-1 z-20 bg-white border border-[#e0e0e0] rounded shadow-md max-h-60 overflow-y-auto">
              {searchResults.map((res) => (
                <button
                  key={res.id}
                  type="button"
                  onClick={() => {
                    if (res.level === 'MUN' && res.ufCode) onEnsureUfLoaded(res.ufCode);
                    onAdd(res);
                    setQuery('');
                  }}
                  className="w-full px-3 py-2 text-left hover:bg-[#faf4f5] transition-colors border-b border-[#f0f0f0] last:border-b-0 cursor-pointer"
                >
                  <div className="text-xs font-medium text-neutral-900">{res.name}</div>
                  <div className="text-[11px] text-neutral-500">{res.subtitle}</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

{filtersSummary && onResetFilters && (
        <div className="mb-3.5 px-3 py-1.5 bg-[#faf4f5] border border-[#e5c6cd] rounded flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-700">
          <span>
            Filtro ativo do mapa: <strong className="text-[#4a0616]">{filtersSummary}</strong>
          </span>
          <button
            type="button"
            onClick={onResetFilters}
            className="text-[11px] font-medium text-[#6b1024] hover:underline cursor-pointer"
          >
            Limpar filtros
          </button>
        </div>
      )}

      {/* Quick benchmark preset buttons */}
      {(canAddUfPreset || canAddBrPreset) && pinned.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-3.5">
          <span className="text-[11px] text-neutral-500">Comparar rapidamente com:</span>
          {canAddUfPreset && suggestedUf && (
            <button
              type="button"
              onClick={() => onAdd(suggestedUf)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#1d4ed8] bg-white border border-[#bfdbfe] hover:bg-[#eff6ff] rounded transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Média de {suggestedUf.name}</span>
            </button>
          )}
          {canAddBrPreset && (
            <button
              type="button"
              onClick={() =>
                onAdd({
                  id: 'br',
                  level: 'BR',
                  code: 'BR',
                  name: 'Brasil',
                  subtitle: 'Média nacional (27 UFs)',
                })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-[#0f766e] bg-white border border-[#99f6e4] hover:bg-[#f0fdfa] rounded transition-colors cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              <span>Média do Brasil</span>
            </button>
          )}
        </div>
      )}

      {/* Pinned items side-by-side */}
      {pinned.length === 0 ? (
        <div className="py-8 text-center border border-dashed border-[#dedede] rounded bg-white px-4">
          <p className="text-xs text-neutral-500">
            Use a busca acima ou clique em &ldquo;Fixar no comparador&rdquo; no painel lateral
            para comparar até 3 municípios, estados ou a média do Brasil.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            className={`grid grid-cols-1 gap-3 ${
              pinned.length === 3
                ? 'md:grid-cols-3'
                : pinned.length === 2
                  ? 'md:grid-cols-2'
                  : 'md:grid-cols-1 max-w-md'
            }`}
          >
            {pinned.map((item, idx) => {
              const rec = getBreakdownForYear(item);
              const pop = rec?.population ?? 0;
              const rate = rec && pop > 0 ? (rec.total / pop) * 100000 : null;
              const pontoCego = rec
                ? computePontoCegoFromCounts({
                    rawTotal: rec.total,
                    racial: rec.racial,
                    estciv: rec.estciv,
                    lococor: rec.lococor,
                    esc2010: rec.esc2010,
obitosComLacuna: rec.obitosComLacuna,
                    lacunaDenom: rec.lacunaDenom,
                    intencaoIndeterminada: rec.intencaoIndeterminada,
                    intencaoDenom: rec.intencaoDenom,
                  })
                : null;
              const primaryPct =
                pontoCego?.hasExactLacuna && pontoCego.lacunaPct !== null
                  ? pontoCego.lacunaPct
                  : (pontoCego?.compositePct ?? null);
              const tier = getPontoCegoTier(primaryPct);

              // 5-year change from series
              const series = seriesByItem[idx];
              const ptEnd = series.find((p) => p.year === selectedYear);
              const ptBase = series.find((p) => p.year === selectedYear - 5);
              const valEnd = ptEnd ? (metricMode === 'rate' ? ptEnd.rate : ptEnd.count) : null;
              const valBase = ptBase ? (metricMode === 'rate' ? ptBase.rate : ptBase.count) : null;
              const delta5y =
                valEnd !== null && valBase !== null && valBase > 0
                  ? ((valEnd - valBase) / valBase) * 100
                  : null;

              return (
                <div
                  key={item.id}
                  className="bg-white border border-[#e5e5e5] rounded p-3.5 flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          className="inline-block w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: COMPARE_COLORS[idx] }}
                          aria-hidden="true"
                        />
                        <h3 className="font-display text-sm font-semibold text-neutral-900 truncate">
                          {item.name}
                        </h3>
                      </div>
                      <p className="text-[11px] text-neutral-500 mt-0.5 truncate">{item.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onRemove(item.id)}
                      className="p-1 text-neutral-400 hover:text-neutral-800 rounded cursor-pointer shrink-0"
                      aria-label={`Remover ${item.name} do comparador`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {rec ? (
                    <div className="mt-3 pt-2.5 border-t border-[#f0f0f0] grid grid-cols-3 gap-2 text-center font-mono-num">
                      <div>
                        <div className="text-[10px] text-neutral-500 font-sans">
                          Registros ({selectedYear})
                        </div>
                        <div className="text-sm font-semibold text-neutral-900">
                          {formatNumberBR(rec.total, 0)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500 font-sans">População</div>
                        <div className="text-sm font-semibold text-neutral-900">
                          {pop > 0 ? formatNumberBR(pop, 0) : '—'}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] text-neutral-500 font-sans">Taxa/100 mil</div>
                        <div
                          className="text-sm font-semibold"
                          style={{ color: COMPARE_COLORS[idx] }}
                        >
                          {rate !== null ? formatNumberBR(rate, 2) : '—'}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-3 pt-2.5 border-t border-[#f0f0f0] text-[11px] text-neutral-500">
                      Sem dados publicados para {selectedYear}.
                    </p>
                  )}

                  {rec && (
                    <div className="mt-2 pt-2 border-t border-[#f0f0f0] flex flex-wrap justify-between gap-2 text-[11px] text-neutral-600 font-mono-num">
                      <span>
                        Δ 5a:{' '}
                        {delta5y !== null ? (
                          <strong
                            className={
                              delta5y > 0
                                ? 'text-[#6b1024]'
                                : delta5y < 0
                                  ? 'text-emerald-700'
                                  : 'text-neutral-700'
                            }
                          >
                            {delta5y > 0 ? '+' : ''}
                            {formatNumberBR(delta5y, 1)}%
                          </strong>
                        ) : (
                          '—'
                        )}
                      </span>
                      <span>
                        Ponto Cego:{' '}
                        <strong className={tier.textClass}>
                          {primaryPct !== null
                            ? `${formatNumberBR(primaryPct, 1)}%`
                            : '—'}
                        </strong>
                      </span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {mergedChartData.length > 0 && (
            <div className="bg-white border border-[#e5e5e5] rounded p-3.5">
              <div className="text-xs font-medium text-neutral-700 mb-2">
                Curva histórica comparada (
                {metricMode === 'rate' ? 'Taxa por 100 mil hab.' : 'Números absolutos'})
              </div>
              <div className="h-[245px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart
                    data={mergedChartData}
                    margin={{ top: 6, right: 12, left: -12, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="#efefef" />
                    <XAxis dataKey="year" tick={{ fontSize: 11, fill: '#525252' }} />
                    <YAxis tick={{ fontSize: 11, fill: '#737373' }} />
                    <Tooltip
                      formatter={(val: unknown, name: unknown) => {
                        const found = pinned.find((p) => p.id === String(name));
                        return [
                          formatNumberBR(Number(val), metricMode === 'rate' ? 2 : 0),
                          found?.name || String(name),
                        ];
                      }}
                      contentStyle={{
                        fontSize: '12px',
                        borderRadius: '4px',
                        border: '1px solid #e5e5e5',
                      }}
                    />
                    <Legend
                      formatter={(val) => pinned.find((p) => p.id === val)?.name || val}
                      wrapperStyle={{ fontSize: '12px' }}
                    />
                    {pinned.map((item, idx) => (
                      <Line
                        key={item.id}
                        type="monotone"
                        dataKey={item.id}
                        stroke={COMPARE_COLORS[idx]}
                        strokeWidth={2.2}
                        dot={mergedChartData.length <= 20 ? { r: 2.5 } : false}
                        activeDot={{ r: 4.5 }}
                        connectNulls
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

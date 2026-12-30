import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  FileSpreadsheet,
  Link2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ChoroplethMap } from './components/ChoroplethMap';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FilterPanel, DimensionAvailability } from './components/FilterPanel';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import type { DashboardTabKey } from './components/DashboardTabsPanel';
import { RightSidebar } from './components/RightSidebar';
import {
  ACTIVE_FILTER_KEYS,
  AggregatedPeriodMetric,
  aggregateRecordsAcrossPeriod,
  buildTimeSeries,
  buildYearMonthMatrix,
  computeFiveYearGrowthRanking,
  getActiveFilters,
  getMetricValue,
  getPeriodYears,
  getPopSizeLabel,
  matchesPopSize,
  summarizeScope,
} from './lib/aggregation';
import { BuiltinDataset, loadBuiltinCsvDataset, loadBuiltinUfDataset } from './lib/csvParser';
import {
  exportFilteredCsv,
  exportMapPng,
  formatFiltersSummary,
} from './lib/exportUtils';
import {
  fetchAllMunicipalityDirectory,
  fetchIbgeMalha,
  fetchMunicipalityBairros,
  fetchMunicipalityNames,
  fetchMunicipalityOutline,
  fetchMunicipalitySubdivisions,
  GeoFeatureCollection,
  MunicipalityBairrosGeo,
  MunicipalitySubdivisions,
  resolveMunicipalityCode7,
} from './lib/ibge';
import { buildDashboardQuery, parseDashboardUrl } from './lib/urlState';
import type { AnalysisSnapshot } from './lib/analysisSnapshot';
import {
  BreakdownDimensionKey,
  ComparatorItem,
  DEFAULT_YEARS,
  FilterState,
  INITIAL_FILTERS,
  LocalityRecord,
  MetricMode,
  PeriodWindow,
  PopSizeBracket,
  ScaleMode,
  UF_BY_CODE,
} from './types/data';

// Code-splitting: abas secundárias e modais são baixados sob demanda
const CitationModal = lazy(() =>
  import('./components/CitationModal').then((m) => ({ default: m.CitationModal })),
);
const ChangelogModal = lazy(() =>
  import('./components/ChangelogModal').then((m) => ({ default: m.ChangelogModal })),
);
const AboutModal = lazy(() =>
  import('./components/AboutModal').then((m) => ({ default: m.AboutModal })),
);
const AnalysisModal = lazy(() =>
  import('./components/AnalysisModal').then((m) => ({ default: m.AnalysisModal })),
);
const DeterminantsTab = lazy(() =>
  import('./components/DeterminantsTab').then((m) => ({
    default: m.DeterminantsTab,
  })),
);
const ComparatorSection = lazy(() =>
  import('./components/ComparatorSection').then((m) => ({ default: m.ComparatorSection })),
);
const DemographicProfileTab = lazy(() =>
  import('./components/DemographicProfileTab').then((m) => ({
    default: m.DemographicProfileTab,
  })),
);
const MethodologySection = lazy(() =>
  import('./components/MethodologySection').then((m) => ({ default: m.MethodologySection })),
);
const MunicipalitySubdivisionsPanel = lazy(() =>
  import('./components/MunicipalitySubdivisionsPanel').then((m) => ({
    default: m.MunicipalitySubdivisionsPanel,
  })),
);
const SeasonalityChart = lazy(() =>
  import('./components/SeasonalityChart').then((m) => ({ default: m.SeasonalityChart })),
);
const RankingTab = lazy(() =>
  import('./components/DashboardTabsPanel').then((m) => ({ default: m.RankingTab })),
);

function TabLoadingFallback() {
  return (
    <div className="flex-1 min-h-[200px] flex items-center justify-center text-xs text-neutral-500">
      Carregando visualização...
    </div>
  );
}

const PRELIMINARY_YEARS = [2025];
const POPULATION_SOURCE_NOTE =
  'A população de referência utiliza os Censos do IBGE (1996, 2000, 2007, 2010 e 2022) e estimativas/projeções oficiais do IBGE para os anos intercensitários. Em 2023, o denominador repete o Censo 2022 com retificações pontuais do IBGE/TCU; a transição entre a projeção de 2021, o Censo 2022 e a estimativa de 2024 pode gerar degraus pontuais nas taxas por 100 mil habitantes.';

// Feature flag: mantém toda a funcionalidade de bairros/subdivisões dentro do site, porém oculta por enquanto.
// Para reativar o duplo clique município → bairros e o botão "Ver divisões / bairros", altere para true.
const ENABLE_BAIRROS_DRILLDOWN = false;

function DashboardApp() {
  // Static JSON baseline data state
  const [builtinData, setBuiltinData] = useState<BuiltinDataset | null>(null);
  const [ufDataByCode, setUfDataByCode] = useState<
    Record<string, Record<number, Record<string, LocalityRecord>>>
  >({});
  const [dataLoading, setDataLoading] = useState(true);

  // Initial URL query parameters (parsed once on mount)
  const initialUrlState = useMemo(
    () => (typeof window !== 'undefined' ? parseDashboardUrl(window.location.search) : {}),
    [],
  );
  const urlBootReadyRef = useRef(false);

  // Map & IBGE boundary state
  const [level, setLevel] = useState<'BR' | 'UF' | 'MUN'>(
    ENABLE_BAIRROS_DRILLDOWN &&
      initialUrlState.openSubdivisions &&
      initialUrlState.ufCode &&
      initialUrlState.munCode
      ? 'MUN'
      : initialUrlState.ufCode
        ? 'UF'
        : 'BR',
  );
  const [activeUfCode, setActiveUfCode] = useState<string | null>(initialUrlState.ufCode || null);
  const [selectedUfOnBr, setSelectedUfOnBr] = useState<string | null>(null);
  const [focusedMunCode, setFocusedMunCode] = useState<string | null>(
    initialUrlState.munCode || null,
  );
  const [geojson, setGeojson] = useState<GeoFeatureCollection | null>(null);
  const [bairrosGeo, setBairrosGeo] = useState<MunicipalityBairrosGeo | null>(null);
  const [selectedBairroCode, setSelectedBairroCode] = useState<string | null>(null);
  const [subdivisions, setSubdivisions] = useState<MunicipalitySubdivisions | null>(null);
  const [subdivisionsLoading, setSubdivisionsLoading] = useState(false);
  const [mapLoading, setMapLoading] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [municipalityNames, setMunicipalityNames] = useState<Record<string, string>>({});
  const [municipalityDirectory, setMunicipalityDirectory] = useState<
    Array<{ code6: string; ufCode: string; name: string }>
  >([]);
  const mapSvgRef = useRef<SVGSVGElement | null>(null);
  const mapRequestIdRef = useRef(0);
  const [legendTicks, setLegendTicks] = useState<number[]>([]);

  // View & filter controls
  const [filters, setFilters] = useState<FilterState>(initialUrlState.filters || INITIAL_FILTERS);
  const [popSize, setPopSize] = useState<Exclude<PopSizeBracket, 'Todas'>[]>(
    initialUrlState.popSize || [],
  );
  const [selectedYear, setSelectedYear] = useState<number>(initialUrlState.year || 2025);
  const [metricMode, setMetricMode] = useState<MetricMode>(initialUrlState.metricMode || 'rate');
  const [periodWindow, setPeriodWindow] = useState<PeriodWindow>(
    initialUrlState.periodWindow || 1,
  );
  const [scaleMode, setScaleMode] = useState<ScaleMode>(initialUrlState.scaleMode || 'linear');
  const [quickSearch, setQuickSearch] = useState('');
  const [activeSuggestionIdx, setActiveSuggestionIdx] = useState(0);
  const [pinnedCompare, setPinnedCompare] = useState<ComparatorItem[]>(
    initialUrlState.pinned || [],
  );

  // UI overlays & feedback
const [activeTab, setActiveTab] = useState<DashboardTabKey>(initialUrlState.tab || 'mapa');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [citationOpen, setCitationOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [sidebarHighlight, setSidebarHighlight] = useState(false);

  // Load bundled full-Brazil JSON on boot
  useEffect(() => {
    let active = true;
    async function boot() {
      setDataLoading(true);
      try {
        const builtin = await loadBuiltinCsvDataset();
        if (!active) return;

        if (builtin) {
          setBuiltinData(builtin);
          const years = builtin.years.length > 0 ? builtin.years : DEFAULT_YEARS;
          const urlYear = initialUrlState.year;
          const preferred =
            urlYear && years.includes(urlYear) ? urlYear : years[years.length - 1];
          setSelectedYear(preferred);
        } else {
          setSelectedYear(DEFAULT_YEARS[DEFAULT_YEARS.length - 1]);
        }
        urlBootReadyRef.current = true;
      } catch (err) {
        console.error('Erro ao carregar dados iniciais:', err);
      } finally {
        if (active) setDataLoading(false);
      }
    }
    void boot();
    void fetchAllMunicipalityDirectory().then((dir) => {
      if (active) setMunicipalityDirectory(dir);
    });
    return () => {
      active = false;
    };
  }, [initialUrlState.year]);

  // Enrich municipality names in comparator items restored from URL query string
  useEffect(() => {
    if (municipalityDirectory.length === 0) return;
    setPinnedCompare((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (item.level === 'MUN' && item.name === item.code) {
          const found = municipalityDirectory.find((m) => m.code6 === item.code);
          if (found) {
            changed = true;
            return { ...item, name: found.name };
          }
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [municipalityDirectory]);

  // Keep shareable URL query string synchronized with active filters & view
  useEffect(() => {
    if (!urlBootReadyRef.current || typeof window === 'undefined') return;
const qs = buildDashboardQuery({
      tab: activeTab,
      year: selectedYear,
      periodWindow,
      scaleMode,
      metricMode,
      popSize,
      level,
      ufCode: activeUfCode,
      munCode: focusedMunCode,
      filters,
      pinned: pinnedCompare,
    });
    if (window.location.search !== qs) {
      window.history.replaceState(null, '', `${window.location.pathname}${qs}${window.location.hash}`);
    }
  }, [
    activeTab,
    selectedYear,
    periodWindow,
    scaleMode,
    metricMode,
    popSize,
    level,
    activeUfCode,
    focusedMunCode,
    filters,
    pinnedCompare,
  ]);

  const brasilData = useMemo<Record<number, Record<string, LocalityRecord>>>(
    () => builtinData?.brasilData || {},
    [builtinData],
  );

  const availableUfs = useMemo(
    () => builtinData?.availableUfs || {},
    [builtinData],
  );

  const availableDimensions = useMemo(
    () => builtinData?.availableDimensions || {},
    [builtinData],
  );

  // Load IBGE GeoJSON + municipal names / subdivisions & static UF JSON (on demand per UF)
  const loadMapView = useCallback(
    async (nextLevel: 'BR' | 'UF' | 'MUN', ufCode: string | null, munCode: string | null) => {
      const reqId = ++mapRequestIdRef.current;
      setMapLoading(true);
      setMapError(null);
      try {
        if (nextLevel === 'BR' || !ufCode) {
          const geo = await fetchIbgeMalha('BR');
          if (reqId !== mapRequestIdRef.current) return;
          setGeojson(geo);
          setMunicipalityNames({});
          setBairrosGeo(null);
          setSelectedBairroCode(null);
          setSubdivisions(null);
          setSubdivisionsLoading(false);
        } else if (nextLevel === 'UF' || !munCode) {
          setBairrosGeo(null);
          setSelectedBairroCode(null);
          setSubdivisions(null);
          setSubdivisionsLoading(false);
          const [geo, names, staticUfData] = await Promise.all([
            fetchIbgeMalha('UF', ufCode),
            fetchMunicipalityNames(ufCode),
            loadBuiltinUfDataset(ufCode),
          ]);
          if (reqId !== mapRequestIdRef.current) return;
          setGeojson(geo);
          setMunicipalityNames(names);
          if (Object.keys(staticUfData).length > 0) {
            setUfDataByCode((prev) => ({
              ...prev,
              [ufCode]: staticUfData,
            }));
          }
        } else {
          // Municipal detail view: prefer official IBGE Censo 2022 bairros/distritos/subdistritos polygons
          setSubdivisionsLoading(true);
          setSelectedBairroCode(null);
          const [names, code7, bairros, staticUfData] = await Promise.all([
            fetchMunicipalityNames(ufCode),
            resolveMunicipalityCode7(ufCode, munCode),
            fetchMunicipalityBairros(munCode),
            loadBuiltinUfDataset(ufCode),
          ]);
          if (reqId !== mapRequestIdRef.current) return;
          setMunicipalityNames(names);
          if (Object.keys(staticUfData).length > 0) {
            setUfDataByCode((prev) => ({
              ...prev,
              [ufCode]: staticUfData,
            }));
          }

          if (bairros && bairros.geojson.features.length > 0) {
            setBairrosGeo(bairros);
            setGeojson(bairros.geojson);
            setSubdivisions(null);
          } else if (code7) {
            setBairrosGeo(null);
            const [outline, subs] = await Promise.all([
              fetchMunicipalityOutline(code7),
              fetchMunicipalitySubdivisions(code7),
            ]);
            if (reqId !== mapRequestIdRef.current) return;
            setGeojson(outline);
            setSubdivisions(subs);
          } else {
            setBairrosGeo(null);
            const fallbackGeo = await fetchIbgeMalha('UF', ufCode);
            if (reqId !== mapRequestIdRef.current) return;
            setGeojson(fallbackGeo);
            setSubdivisions({ subdistritos: [], distritos: [] });
          }
          setSubdivisionsLoading(false);
        }
      } catch (err) {
        if (reqId !== mapRequestIdRef.current) return;
        setSubdivisionsLoading(false);
        setMapError(
          err instanceof Error ? err.message : 'Erro ao carregar o mapa do IBGE.',
        );
      } finally {
        if (reqId === mapRequestIdRef.current) {
          setMapLoading(false);
        }
      }
    },
    [],
  );

  const mapMunTarget = level === 'MUN' ? focusedMunCode : null;

  useEffect(() => {
    void loadMapView(level, activeUfCode, mapMunTarget);
  }, [level, activeUfCode, mapMunTarget, loadMapView]);

  const availableYears = useMemo(() => {
    if (builtinData?.years && builtinData.years.length > 0) {
      return builtinData.years;
    }
    return DEFAULT_YEARS;
  }, [builtinData]);

  // Keep selectedYear strictly synchronized with availableYears if range shrinks or expands
  useEffect(() => {
    if (availableYears.length === 0) return;
    if (!availableYears.includes(selectedYear)) {
      setSelectedYear(availableYears[availableYears.length - 1]);
    }
  }, [availableYears, selectedYear]);

  const periodYears = useMemo(
    () => getPeriodYears(selectedYear, periodWindow),
    [selectedYear, periodWindow],
  );

  const periodLabel = useMemo(() => {
    if (periodWindow === 1) return `${selectedYear}`;
    const start = periodYears[0];
    const end = periodYears[periodYears.length - 1];
    return `Média ${start}–${end}`;
  }, [periodWindow, periodYears, selectedYear]);

  // Active dataset map for current view (Brasil states or UF municipalities)
  const currentYearlySource = useMemo(() => {
    if (level === 'BR' || !activeUfCode) return brasilData;
    return ufDataByCode[activeUfCode] || {};
  }, [level, activeUfCode, brasilData, ufDataByCode]);

  // Unfiltered period metrics used to compute exact availability of variables/options
  const unfilteredMetricsMap = useMemo(
    () => aggregateRecordsAcrossPeriod(currentYearlySource, periodYears, INITIAL_FILTERS),
    [currentYearlySource, periodYears],
  );

  // Dimension & individual option availability for the active scope (always unfiltered so active filters never disable sibling options)
  const dimensionAvailability = useMemo<DimensionAvailability>(() => {
    const hasDimension: Partial<Record<BreakdownDimensionKey, boolean>> = {};
    const optionCounts: Partial<Record<BreakdownDimensionKey, Record<string, number>>> = {};
    const popSizeCounts: Record<Exclude<PopSizeBracket, 'Todas'>, number> = {
      ate20k: 0,
      '20k_100k': 0,
      '100k_500k': 0,
      acima500k: 0,
    };

    const addBreakdowns = (
      src?: Partial<Record<BreakdownDimensionKey, Record<string, number>>>,
    ) => {
      if (!src) return;
      for (const dimKey of ACTIVE_FILTER_KEYS) {
        const dimMap = src[dimKey];
        if (!dimMap) continue;
        if (!optionCounts[dimKey]) optionCounts[dimKey] = {};
        const target = optionCounts[dimKey]!;
        for (const [cat, val] of Object.entries(dimMap)) {
          const v = val || 0;
          if (v > 0) target[cat] = (target[cat] ?? 0) + v;
        }
      }
    };

    const targetSingleCode = level === 'BR' ? selectedUfOnBr : focusedMunCode;
    if (targetSingleCode) {
      addBreakdowns(unfilteredMetricsMap[targetSingleCode]?.breakdowns);
    } else {
      for (const item of Object.values(unfilteredMetricsMap)) {
        addBreakdowns(item.breakdowns);
      }
    }

    for (const dimKey of ACTIVE_FILTER_KEYS) {
      const counts = optionCounts[dimKey];
      const sum = counts ? Object.values(counts).reduce((acc, v) => acc + v, 0) : 0;
      hasDimension[dimKey] = sum > 0;
    }

    if (level === 'UF') {
      for (const item of Object.values(unfilteredMetricsMap)) {
        if (matchesPopSize(item.population, 'ate20k')) popSizeCounts.ate20k += 1;
        else if (matchesPopSize(item.population, '20k_100k')) popSizeCounts['20k_100k'] += 1;
        else if (matchesPopSize(item.population, '100k_500k')) popSizeCounts['100k_500k'] += 1;
        else if (matchesPopSize(item.population, 'acima500k')) popSizeCounts.acima500k += 1;
      }
    }

    return { hasDimension, optionCounts, popSizeCounts };
  }, [level, selectedUfOnBr, focusedMunCode, unfilteredMetricsMap]);

  // Aggregated metrics across selected period & filters (full state/BR set)
  const rawMetricsMap = useMemo(() => {
    const raw = aggregateRecordsAcrossPeriod(currentYearlySource, periodYears, filters);
    // Enrich municipal names with official IBGE dictionary
    if (level !== 'BR') {
      const enriched: Record<string, AggregatedPeriodMetric> = {};
      for (const [code, item] of Object.entries(raw)) {
        enriched[code] = {
          ...item,
          name: municipalityNames[code] || item.name,
        };
      }
      return enriched;
    }
    return raw;
  }, [currentYearlySource, periodYears, filters, level, municipalityNames]);

  // Apply population size bracket filter at municipal UF level (avoid hiding states on BR or opened MUN outline)
  const metricsMap = useMemo(() => {
    if (level !== 'UF' || popSize.length === 0) return rawMetricsMap;
    const filtered: Record<string, AggregatedPeriodMetric> = {};
    for (const [code, item] of Object.entries(rawMetricsMap)) {
      if (matchesPopSize(item.population, popSize)) {
        filtered[code] = item;
      }
    }
    return filtered;
  }, [rawMetricsMap, level, popSize]);

  // Brasil-level metrics (always available for benchmark!)
  const brasilMetricsMap = useMemo(
    () => aggregateRecordsAcrossPeriod(brasilData, periodYears, filters),
    [brasilData, periodYears, filters],
  );

  const brasilSummary = useMemo(
    () => summarizeScope(Object.values(brasilMetricsMap)),
    [brasilMetricsMap],
  );

  const rawMapSummary = useMemo(
    () => summarizeScope(Object.values(rawMetricsMap)),
    [rawMetricsMap],
  );

  const currentMapSummary = useMemo(
    () => summarizeScope(Object.values(metricsMap)),
    [metricsMap],
  );

  // Scope displayed in RightSidebar & Seasonality (focused state or municipality)
  const focusedItem = useMemo(() => {
    if (level === 'BR' && selectedUfOnBr) return rawMetricsMap[selectedUfOnBr];
    if (level !== 'BR' && focusedMunCode) return rawMetricsMap[focusedMunCode];
    return undefined;
  }, [level, selectedUfOnBr, focusedMunCode, rawMetricsMap]);

  const activeScopeSummary = useMemo(() => {
    if (focusedItem) {
      return {
        totalCount: focusedItem.totalCount,
        population: focusedItem.population,
        rate: focusedItem.rate,
        isEstimated: focusedItem.isEstimated,
        months: focusedItem.months,
        pontoCego: focusedItem.pontoCego,
      };
    }
    return {
      totalCount: currentMapSummary.totalCount,
      population: currentMapSummary.population,
      rate: currentMapSummary.rate,
      isEstimated: currentMapSummary.isEstimated,
      months: currentMapSummary.months,
      pontoCego: currentMapSummary.pontoCego,
    };
  }, [focusedItem, currentMapSummary]);

  const scopeTitle = useMemo(() => {
    if (level === 'BR') {
      if (selectedUfOnBr) {
        return UF_BY_CODE[selectedUfOnBr]?.name || selectedUfOnBr;
      }
      return 'Brasil';
    }
    if (!activeUfCode) return 'Brasil';
    const ufName = UF_BY_CODE[activeUfCode]?.name || activeUfCode;
    if (focusedMunCode) {
      const munName =
        municipalityNames[focusedMunCode] || focusedItem?.name || focusedMunCode;
      return `${munName} (${UF_BY_CODE[activeUfCode]?.sigla || activeUfCode})`;
    }
    return ufName;
  }, [level, selectedUfOnBr, activeUfCode, focusedMunCode, municipalityNames, focusedItem]);

  // Benchmarks (vs. State and vs. Brazil)
  const benchmarkUf = useMemo(() => {
    if (level === 'BR' || !activeUfCode || !focusedMunCode) return null;
    const sigla = UF_BY_CODE[activeUfCode]?.sigla || activeUfCode;
    if (rawMapSummary.rate === null) return null;
    return { label: `do ${sigla}`, rate: rawMapSummary.rate };
  }, [level, activeUfCode, focusedMunCode, rawMapSummary.rate]);

  const benchmarkBr = useMemo(() => {
    if (level === 'BR' && !selectedUfOnBr) return null;
    if (brasilSummary.rate === null) return null;
    return { label: 'Brasil', rate: brasilSummary.rate };
  }, [level, selectedUfOnBr, brasilSummary.rate]);

  // Historical time series for current scope
  const timeSeries = useMemo(() => {
    if (level === 'BR') {
      return buildTimeSeries(
        brasilData,
        availableYears,
        filters,
        selectedUfOnBr || undefined,
      );
    }
    if (!activeUfCode) {
      return buildTimeSeries(brasilData, availableYears, filters);
    }
    if (focusedMunCode) {
      return buildTimeSeries(
        currentYearlySource,
        availableYears,
        filters,
        focusedMunCode,
      );
    }
    // Whole state series: prefer municipal sum if loaded, else Brasil state row
    const fromMun = buildTimeSeries(currentYearlySource, availableYears, filters);
    if (fromMun.length > 0) return fromMun;
    return buildTimeSeries(brasilData, availableYears, filters, activeUfCode);
  }, [
    level,
    selectedUfOnBr,
    activeUfCode,
    focusedMunCode,
    brasilData,
    currentYearlySource,
    availableYears,
    filters,
  ]);

  // Year × Month heatmap rows for Seasonality view
  const heatmapRows = useMemo(() => {
    if (level === 'BR') {
      return buildYearMonthMatrix(
        brasilData,
        availableYears,
        selectedUfOnBr || undefined,
      );
    }
    if (!activeUfCode) {
      return buildYearMonthMatrix(brasilData, availableYears);
    }
    if (focusedMunCode) {
      return buildYearMonthMatrix(currentYearlySource, availableYears, focusedMunCode);
    }
    return buildYearMonthMatrix(currentYearlySource, availableYears);
  }, [level, selectedUfOnBr, activeUfCode, focusedMunCode, brasilData, currentYearlySource, availableYears]);

  // Top 10 ranking (respects filters + population size bracket)
  const ranking = useMemo(() => {
    return Object.values(metricsMap)
      .filter((item) => {
        const v = getMetricValue(item, metricMode);
        return v !== null && v > 0;
      })
      .sort((a, b) => (getMetricValue(b, metricMode) ?? 0) - (getMetricValue(a, metricMode) ?? 0))
      .slice(0, 10);
  }, [metricsMap, metricMode]);

  // Top 10 5-year growth ranking (respects filters + population size bracket)
  const { items: growthRanking, baseYear: growthBaseYear } = useMemo(
    () =>
      computeFiveYearGrowthRanking({
        yearlyMaps: currentYearlySource,
        selectedYear,
        availableYears,
        filters,
        metricMode,
        popSize: level === 'UF' ? popSize : [],
        isMunicipalLevel: level !== 'BR',
        namesMap: level !== 'BR' ? municipalityNames : undefined,
        limit: 10,
      }),
    [
      currentYearlySource,
      selectedYear,
      availableYears,
      filters,
      metricMode,
      popSize,
      level,
      municipalityNames,
    ],
  );

  const rankingTitle = useMemo(() => {
    const noun = level === 'BR' ? 'Estados' : 'Municípios';
    return metricMode === 'rate'
      ? `${noun} com Maiores Taxas`
      : `${noun} com Maiores Registros`;
  }, [level, metricMode]);

  const filtersSummary = useMemo(
    () => formatFiltersSummary(filters, getPopSizeLabel(popSize)),
    [filters, popSize],
  );

const shareUrl = useMemo(() => {
    if (typeof window === 'undefined') return '';
    return `${window.location.origin}${window.location.pathname}${buildDashboardQuery({
      tab: activeTab,
      year: selectedYear,
      periodWindow,
      scaleMode,
      metricMode,
      popSize,
      level,
      ufCode: activeUfCode,
      munCode: focusedMunCode,
      filters,
      pinned: pinnedCompare,
    })}`;
  }, [
    activeTab,
    selectedYear,
    periodWindow,
    scaleMode,
    metricMode,
    popSize,
    level,
    activeUfCode,
    focusedMunCode,
    filters,
    pinnedCompare,
  ]);

  // Quick search suggestions in map toolbar
  const quickSuggestions = useMemo(() => {
    const q = quickSearch
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
    if (!q) return [];
    const results: Array<{ kind: 'UF' | 'MUN'; code: string; ufCode: string; label: string; sub: string }> = [];

    for (const [code, uf] of Object.entries(UF_BY_CODE)) {
      const n = uf.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (n.includes(q) || uf.sigla.toLowerCase() === q) {
        results.push({
          kind: 'UF',
          code,
          ufCode: code,
          label: uf.name,
          sub: `Estado · ${uf.sigla}`,
        });
      }
    }

    for (const m of municipalityDirectory) {
      const n = m.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      if (n.includes(q) || m.code6.startsWith(q)) {
        results.push({
          kind: 'MUN',
          code: m.code6,
          ufCode: m.ufCode,
          label: m.name,
          sub: `${UF_BY_CODE[m.ufCode]?.sigla || m.ufCode} · IBGE ${m.code6}`,
        });
        if (results.length >= 8) break;
      }
    }
    return results;
  }, [quickSearch, municipalityDirectory]);

  const hasAnyData =
    Object.keys(brasilData).length > 0 || Object.keys(availableUfs).length > 0;

  const activeFilterCount =
    getActiveFilters(filters).reduce((acc, f) => acc + f.values.length, 0) +
    (level === 'UF' ? popSize.length : 0);

    const hasDemographicFilter = getActiveFilters(filters).length > 0;

 const analysisSnapshot = useMemo<AnalysisSnapshot>(() => {
    const territoryLevel: AnalysisSnapshot['territoryLevel'] =
      level === 'BR'
        ? selectedUfOnBr
          ? 'UF'
          : 'Brasil'
        : focusedMunCode
          ? 'Município'
          : 'UF';

    const refParts: string[] = [];
    if (benchmarkUf) {
      refParts.push(`Média ${benchmarkUf.label}: ${benchmarkUf.rate.toFixed(2)}/100 mil`);
    }
    if (benchmarkBr) {
      refParts.push(`Média ${benchmarkBr.label}: ${benchmarkBr.rate.toFixed(2)}/100 mil`);
    }

    // Tendência recente (comparação de 5 anos na série histórica)
    let trendLabel: string | undefined;
    const endPoint = timeSeries.find((p) => p.year === selectedYear);
    const idealBaseYear = selectedYear - 5;
    const basePoint =
      timeSeries.find((p) => p.year === idealBaseYear) ||
      timeSeries.filter((p) => p.year < selectedYear).slice(-5)[0];

    if (endPoint && basePoint && basePoint.year !== endPoint.year) {
      const endVal = metricMode === 'rate' ? endPoint.rate : endPoint.count;
      const baseVal = metricMode === 'rate' ? basePoint.rate : basePoint.count;
      if (endVal !== null && baseVal !== null && baseVal > 0) {
        const deltaPct = ((endVal - baseVal) / baseVal) * 100;
        const sign = deltaPct > 0 ? '+' : '';
        const unit = metricMode === 'rate' ? '/100 mil' : ' óbitos';
        const decimals = metricMode === 'rate' ? 2 : 0;
        trendLabel = `${sign}${deltaPct.toFixed(1)}% entre ${basePoint.year} e ${endPoint.year} (de ${baseVal.toFixed(decimals)} para ${endVal.toFixed(decimals)}${unit})`;
      }
    }

    // Índice de Ponto Cego e Intenção Indeterminada (Y10–Y34)
    const pc = activeScopeSummary.pontoCego;
    const blindSpotPct =
      pc.hasExactLacuna && pc.lacunaPct !== null ? pc.lacunaPct : pc.compositePct;
    const undeterminedDeaths = pc.hasIntencaoIndet ? pc.intencaoIndeterminada : null;

    const topHighlights: string[] = [];
    const dimLabels: Record<string, string> = {
      genero: 'Gênero',
      faixaEtaria: 'Faixa etária',
      racial: 'Raça/cor',
      estciv: 'Estado civil',
      esc2010: 'Escolaridade',
      lococor: 'Local',
    };
    for (const [dim, counts] of Object.entries(dimensionAvailability.optionCounts)) {
      if (!counts || !dimLabels[dim]) continue;
      const entries = Object.entries(counts)
        .filter(([k, v]) => v > 0 && !/ignorad|nulo|nao informado|não informado/i.test(k))
        .sort((a, b) => b[1] - a[1]);
      const totalValid = entries.reduce((acc, [, v]) => acc + v, 0);
      if (entries.length > 0 && totalValid > 0) {
        const [topCat, topVal] = entries[0];
        const pct = ((topVal / totalValid) * 100).toFixed(1);
        topHighlights.push(`${dimLabels[dim]}: ${topCat} (${pct}%)`);
      }
    }

    if (pc.worstField) {
      topHighlights.push(
        `Maior lacuna de preenchimento: ${pc.worstField.label} (${pc.worstField.pct.toFixed(1)}% ausente)`,
      );
    }
    if (pc.subnotificacaoPct !== null) {
      topHighlights.push(
        `Peso de Y10–Y34 sobre (X60–X84 + Y10–Y34): ${pc.subnotificacaoPct.toFixed(1)}%`,
      );
    }

    return {
      territoryName: scopeTitle,
      territoryLevel,
      periodLabel,
      metricLabel: metricMode === 'rate' ? 'Taxa por 100 mil hab.' : 'Óbitos absolutos',
      activeFilters: activeFilterCount > 0 ? [filtersSummary] : [],
      totalDeaths: activeScopeSummary.totalCount,
      ratePer100k: activeScopeSummary.rate,
      population: activeScopeSummary.population,
      referenceRateLabel: refParts.length > 0 ? refParts.join(' · ') : undefined,
      trendLabel,
      blindSpotPct,
      undeterminedDeaths,
      topHighlights: topHighlights.length > 0 ? topHighlights : undefined,
    };
  }, [
    level,
    selectedUfOnBr,
    focusedMunCode,
    scopeTitle,
    periodLabel,
    metricMode,
    activeFilterCount,
    filtersSummary,
    activeScopeSummary,
    benchmarkUf,
    benchmarkBr,
    timeSeries,
    selectedYear,
    dimensionAvailability.optionCounts,
  ]);

  const handleFilterChange = <K extends keyof FilterState>(key: K, value: FilterState[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };

  const handleResetFilters = () => {
    setFilters(INITIAL_FILTERS);
    setPopSize([]);
  };

  const triggerSidebarPulse = () => {
    setSidebarHighlight(true);
    window.setTimeout(() => setSidebarHighlight(false), 1200);
  };

  const handlePickSuggestion = (s: {
    kind: 'UF' | 'MUN';
    code: string;
    ufCode: string;
  }) => {
    if (s.kind === 'UF') {
      setActiveUfCode(s.code);
      setSelectedUfOnBr(null);
      setFocusedMunCode(null);
      setLevel('UF');
    } else {
      setActiveUfCode(s.ufCode);
      setSelectedUfOnBr(null);
      setFocusedMunCode(s.code);
      setLevel('UF');
    }
    setQuickSearch('');
    setActiveSuggestionIdx(0);
    triggerSidebarPulse();
  };

  const handleCopyShareLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = shareUrl;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } finally {
        document.body.removeChild(ta);
      }
    }
    setLinkCopied(true);
    window.setTimeout(() => setLinkCopied(false), 2200);
  };

  const handleExportMapPng = async () => {
    if (!mapSvgRef.current || exportingPng) return;
    setExportingPng(true);
    try {
      await exportMapPng({
        svgElement: mapSvgRef.current,
        title: scopeTitle,
        periodLabel,
        metricMode,
        scaleMode,
        filtersSummary,
        legendTicks,
        hasData: Object.keys(metricsMap).length > 0,
      });
    } finally {
      setExportingPng(false);
    }
  };

  const handleExportCsv = () => {
    const exportItems =
      level === 'MUN' && focusedMunCode && focusedItem
        ? [focusedItem]
        : Object.values(metricsMap);
    exportFilteredCsv({
      items: exportItems,
      growthItems: growthRanking,
      level,
      ufCode: activeUfCode,
      scopeTitle,
      periodLabel,
      filtersSummary,
    });
  };

  const handleRegionClick = (code: string) => {
    if (level === 'BR') {
      setSelectedUfOnBr((prev) => (prev === code ? null : code));
      triggerSidebarPulse();
    } else if (level === 'UF') {
      setFocusedMunCode((prev) => (prev === code ? null : code));
      triggerSidebarPulse();
    } else if (level === 'MUN' && bairrosGeo) {
      setSelectedBairroCode((prev) => (prev === code ? null : code));
    }
  };

  const handleRegionDoubleClick = (code: string) => {
    if (level === 'BR') {
      setActiveUfCode(code);
      setSelectedUfOnBr(null);
      setFocusedMunCode(null);
      setSelectedBairroCode(null);
      setLevel('UF');
    } else if (ENABLE_BAIRROS_DRILLDOWN && level === 'UF') {
      setFocusedMunCode(code);
      setSelectedBairroCode(null);
      setLevel('MUN');
    }
  };

  const handleBackToBrazil = () => {
    setLevel('BR');
    setActiveUfCode(null);
    setSelectedUfOnBr(null);
    setFocusedMunCode(null);
    setPopSize([]);
    setBairrosGeo(null);
    setSelectedBairroCode(null);
    setSubdivisions(null);
  };

  const handleBackToState = () => {
    setLevel('UF');
    setBairrosGeo(null);
    setSelectedBairroCode(null);
    setSubdivisions(null);
  };

  const handleSelectRankingItem = (item: { code: string; name: string }) => {
    if (level === 'BR') {
      setSelectedUfOnBr(item.code);
    } else {
      setFocusedMunCode(item.code);
    }
    triggerSidebarPulse();
  };

  const handlePinFocused = () => {
    let item: ComparatorItem | null = null;
    if (level === 'BR' && selectedUfOnBr) {
      item = {
        id: `uf:${selectedUfOnBr}`,
        level: 'UF',
        code: selectedUfOnBr,
        name: UF_BY_CODE[selectedUfOnBr]?.name || selectedUfOnBr,
        subtitle: `Estado · ${UF_BY_CODE[selectedUfOnBr]?.sigla || selectedUfOnBr}`,
      };
    } else if (level !== 'BR' && activeUfCode) {
      item = focusedMunCode
        ? {
            id: `mun:${activeUfCode}:${focusedMunCode}`,
            level: 'MUN',
            code: focusedMunCode,
            ufCode: activeUfCode,
            name: municipalityNames[focusedMunCode] || focusedItem?.name || focusedMunCode,
            subtitle: `${UF_BY_CODE[activeUfCode]?.sigla || activeUfCode} · IBGE ${focusedMunCode}`,
          }
        : {
            id: `uf:${activeUfCode}`,
            level: 'UF',
            code: activeUfCode,
            name: UF_BY_CODE[activeUfCode]?.name || activeUfCode,
            subtitle: `Estado · ${UF_BY_CODE[activeUfCode]?.sigla || activeUfCode}`,
          };
    }
    if (!item) return;

    const toPin = item;
    setPinnedCompare((prev) => {
      if (prev.some((p) => p.id === toPin.id)) return prev;
      if (prev.length >= 3) return [prev[1], prev[2], toPin];
      return [...prev, toPin];
    });

    setActiveTab('comparador');
  };

  const handleEnsureUfLoaded = useCallback(
    (ufCode: string) => {
      if (ufDataByCode[ufCode]) return;
      void loadBuiltinUfDataset(ufCode).then((staticData) => {
        if (Object.keys(staticData).length > 0) {
          setUfDataByCode((prev) => ({ ...prev, [ufCode]: staticData }));
        }
      });
    },
    [ufDataByCode],
  );

  const rawSliderIndex = availableYears.indexOf(selectedYear);
  const sliderIndex =
    rawSliderIndex >= 0 ? rawSliderIndex : Math.max(0, availableYears.length - 1);
  const minSliderYear = availableYears[0];
  const maxSliderYear = availableYears[availableYears.length - 1];

const workspaceTabs: Array<{ key: DashboardTabKey; label: string }> = [
    { key: 'mapa', label: 'Mapa' },
    { key: 'perfil', label: 'Perfil' },
    { key: 'sazonalidade', label: 'Sazonalidade' },
    { key: 'ranking', label: level === 'BR' ? 'Top 10 Estados' : 'Top 10 Municípios' },
    {
      key: 'comparador',
      label: pinnedCompare.length > 0 ? `Comparador (${pinnedCompare.length})` : 'Comparador',
    },
    { key: 'determinantes', label: 'Determinantes' },
    { key: 'metodologia', label: 'Metodologia e Fontes' },
  ];

  const safeActiveTab: DashboardTabKey =
    activeTab === 'serie' || activeTab === 'pontoCego' || activeTab === 'observacoes'
      ? 'mapa'
      : activeTab;
  const showSidebars = safeActiveTab === 'mapa' || safeActiveTab === 'ranking';
const showSharedControls =
    safeActiveTab !== 'comparador' &&
    safeActiveTab !== 'determinantes' &&
    safeActiveTab !== 'metodologia';
  const isPreliminaryYear = PRELIMINARY_YEARS.includes(selectedYear);

return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-white text-neutral-900">
      <Header
        onBrandClick={() => setActiveTab('mapa')}
        onOpenAdmin={() => {}}
        onOpenMobileFilters={showSidebars ? () => setMobileFiltersOpen(true) : undefined}
        onOpenChangelog={() => setChangelogOpen(true)}
        onOpenAbout={() => setAboutOpen(true)}
        activeFilterCount={activeFilterCount}
        isAdminSignedIn={false}
      />

      <main className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto px-4 lg:px-5 py-2.5 flex flex-col">
        {/* Single-Viewport Dashboard Shell: 3 Columns on Mapa/Top 10, Full-Width on other tabs */}
        <div
          className={`flex-1 min-h-0 grid grid-cols-1 gap-3 lg:gap-4 ${
            showSidebars ? 'lg:grid-cols-[238px_minmax(0,1fr)_278px]' : ''
          }`}
        >
          {/* Left Column: Exclusive Accordion Filters (Desktop) */}
          {showSidebars && (
            <aside className="hidden lg:flex lg:flex-col min-h-0">
              <FilterPanel
                filters={filters}
                popSize={popSize}
                level={level}
                availableDimensions={availableDimensions}
                dimensionAvailability={dimensionAvailability}
                selectedYear={selectedYear}
                hasAnyData={hasAnyData}
                onChange={handleFilterChange}
                onPopSizeChange={setPopSize}
                onReset={handleResetFilters}
                onOpenMethodology={() => setActiveTab('metodologia')}
              />
            </aside>
          )}

          {/* Center Main Workspace */}
          <section className="flex flex-col min-w-0 min-h-0">
            {/* Instant Tab Bar (swaps views inside the exact same viewport window) */}
            <div
              className="flex items-center justify-between gap-2 border-b border-[#e5e5e5] mb-2 shrink-0 overflow-x-auto"
              role="tablist"
              aria-label="Visualizações do painel"
            >
              <div className="flex items-center gap-0.5 min-w-0">
                {workspaceTabs.map((tab) => {
                  const isActive = safeActiveTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.key)}
                      className={`px-2 sm:px-2.5 py-1.5 text-[12px] font-medium whitespace-nowrap shrink-0 border-b-2 -mb-px transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6b1024] ${
                        isActive
                          ? 'border-[#6b1024] text-[#4a0616] font-semibold'
                          : 'border-transparent text-neutral-600 hover:text-neutral-900 hover:border-neutral-300'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

{safeActiveTab !== 'mapa' &&
                safeActiveTab !== 'comparador' &&
                safeActiveTab !== 'determinantes' &&
                safeActiveTab !== 'metodologia' && (
                  <span className="hidden xl:inline text-[11px] text-neutral-500 whitespace-nowrap shrink-0">
                    {scopeTitle} · {periodLabel}
                  </span>
                )}
            </div>

            {/* Shared compact controls: Year slider + Scope/Search + Analytical toggles & KPI summary */}
            {showSharedControls && (
              <div className="shrink-0 space-y-1.5 mb-2">
                {/* Row 1: Year slider */}
                <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3 px-0.5">
                  <label
                    htmlFor="year-slider"
                    className="text-xs font-medium text-neutral-700 whitespace-nowrap shrink-0"
                  >
                    Escolha o ano:
                  </label>
                  <div className="flex items-center gap-2 flex-1 min-w-0">
                    <span className="font-mono-num text-[11px] text-neutral-500 whitespace-nowrap shrink-0">
                      {minSliderYear}
                    </span>
                    <input
                      id="year-slider"
                      type="range"
                      min={0}
                      max={Math.max(0, availableYears.length - 1)}
                      value={sliderIndex}
                      onChange={(e) => {
                        const yr = availableYears[Number(e.target.value)];
                        if (yr !== undefined) setSelectedYear(yr);
                      }}
                      className="year-slider flex-1 w-full cursor-pointer"
                    />
                    <span className="font-mono-num text-[11px] text-neutral-500 whitespace-nowrap shrink-0">
                      {maxSliderYear}
                    </span>
                  </div>
                  <span className="font-mono-num text-[13px] font-semibold text-neutral-900 w-12 sm:text-right shrink-0">
                    {selectedYear}
                    {isPreliminaryYear && (
                      <span
                        className="text-[#6b1024] ml-0.5"
                        title="Ano com dados preliminares"
                      >
                        *
                      </span>
                    )}
                  </span>
                </div>

                {/* Row 2: Scope breadcrumb + Quick search */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-[#efefef]">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    {(level === 'UF' || level === 'MUN') && (
                      <button
                        type="button"
                        onClick={handleBackToBrazil}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>Brasil</span>
                      </button>
                    )}
                    {level === 'MUN' && activeUfCode && (
                      <button
                        type="button"
                        onClick={handleBackToState}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-[#6b1024] bg-[#faf4f5] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ArrowLeft className="w-3 h-3" />
                        <span>{UF_BY_CODE[activeUfCode]?.sigla || activeUfCode}</span>
                      </button>
                    )}
                    <div className="text-xs sm:text-[13px] font-display font-semibold text-neutral-800 truncate">
                      {scopeTitle}
                    </div>
                    {level === 'BR' && selectedUfOnBr && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleRegionDoubleClick(selectedUfOnBr)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Abrir municípios</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedUfOnBr(null)}
                          className="text-[11px] text-neutral-500 hover:text-neutral-900 underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Ver Brasil
                        </button>
                      </>
                    )}
                    {level === 'UF' && focusedMunCode && (
                      <>
                        {ENABLE_BAIRROS_DRILLDOWN && (
                          <button
                            type="button"
                            onClick={() => setLevel('MUN')}
                            className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-medium text-[#6b1024] bg-[#faf4f5] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            <span>Ver divisões / bairros</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setFocusedMunCode(null)}
                          className="text-[11px] text-neutral-500 hover:text-neutral-900 underline whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Ver estado
                        </button>
                      </>
                    )}
                    {level === 'MUN' && bairrosGeo && selectedBairroCode && (
                      <button
                        type="button"
                        onClick={() => setSelectedBairroCode(null)}
                        className="text-[11px] text-neutral-500 hover:text-neutral-900 underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Ver município
                      </button>
                    )}
                  </div>

                  {/* Quick locality search */}
                  <div className="relative w-full sm:w-64">
                    <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={quickSearch}
                      onChange={(e) => {
                        setQuickSearch(e.target.value);
                        setActiveSuggestionIdx(0);
                      }}
                      onKeyDown={(e) => {
                        if (!quickSearch || quickSuggestions.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setActiveSuggestionIdx((i) => (i + 1) % quickSuggestions.length);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setActiveSuggestionIdx(
                            (i) => (i - 1 + quickSuggestions.length) % quickSuggestions.length,
                          );
                        } else if (e.key === 'Enter') {
                          e.preventDefault();
                          const chosen =
                            quickSuggestions[activeSuggestionIdx] || quickSuggestions[0];
                          if (chosen) handlePickSuggestion(chosen);
                        } else if (e.key === 'Escape') {
                          setQuickSearch('');
                        }
                      }}
                      placeholder="Buscar UF ou município..."
                      aria-label="Buscar estado ou município para dar zoom automático"
                      className="w-full pl-8 pr-6 py-1 text-[11.5px] bg-[#fafafa] border border-[#dcdcdc] rounded text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-[#6b1024] focus:bg-white"
                    />
                    {quickSearch && (
                      <button
                        type="button"
                        onClick={() => {
                          setQuickSearch('');
                          setActiveSuggestionIdx(0);
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-700 cursor-pointer"
                        aria-label="Limpar busca"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                    {quickSearch && quickSuggestions.length > 0 && (
                      <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-white border border-[#e0e0e0] rounded shadow-md max-h-64 overflow-y-auto">
                        {quickSuggestions.map((s, idx) => (
                          <button
                            key={`${s.kind}-${s.code}`}
                            type="button"
                            onClick={() => handlePickSuggestion(s)}
                            onMouseEnter={() => setActiveSuggestionIdx(idx)}
                            className={`w-full px-3 py-2 text-left border-b border-[#f0f0f0] last:border-b-0 cursor-pointer ${
                              idx === activeSuggestionIdx ? 'bg-[#f3e5e8]' : 'hover:bg-[#faf4f5]'
                            }`}
                          >
                            <div className="text-xs font-medium text-neutral-900">{s.label}</div>
                            <div className="text-[11px] text-neutral-500">{s.sub}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Row 3: Metric / Period / Scale controls + Live inline KPI summary */}
                {safeActiveTab !== 'sazonalidade' && (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <div
                        className="inline-flex items-center bg-[#f2f2f2] p-0.5 rounded border border-[#e2e2e2]"
                        role="group"
                        aria-label="Métrica exibida"
                      >
                        <button
                          type="button"
                          onClick={() => setMetricMode('rate')}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            metricMode === 'rate'
                              ? 'bg-[#6b1024] text-white'
                              : 'text-neutral-700 hover:text-neutral-900'
                          }`}
                        >
                          Taxa / 100 mil
                        </button>
                        <button
                          type="button"
                          onClick={() => setMetricMode('absolute')}
                          className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            metricMode === 'absolute'
                              ? 'bg-[#6b1024] text-white'
                              : 'text-neutral-700 hover:text-neutral-900'
                          }`}
                        >
                          Absoluto
                        </button>
                      </div>

                      <div
                        className="inline-flex items-center bg-[#f2f2f2] p-0.5 rounded border border-[#e2e2e2]"
                        role="group"
                        aria-label="Janela de período"
                      >
                        {([1, 3, 5] as PeriodWindow[]).map((w) => (
                          <button
                            key={w}
                            type="button"
                            onClick={() => setPeriodWindow(w)}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              periodWindow === w
                                ? 'bg-[#6b1024] text-white'
                                : 'text-neutral-700 hover:text-neutral-900'
                            }`}
                          >
                            {w === 1 ? '1 ano' : `${w}a`}
                          </button>
                        ))}
                      </div>

                      {safeActiveTab === 'mapa' && (
                        <div
                          className="inline-flex items-center bg-[#f2f2f2] p-0.5 rounded border border-[#e2e2e2]"
                          role="group"
                          aria-label="Escala de cores"
                        >
                          <button
                            type="button"
                            onClick={() => setScaleMode('linear')}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              scaleMode === 'linear'
                                ? 'bg-[#6b1024] text-white'
                                : 'text-neutral-700 hover:text-neutral-900'
                            }`}
                          >
                            Linear
                          </button>
                          <button
                            type="button"
                            onClick={() => setScaleMode('quantile')}
                            className={`px-2 py-0.5 text-[11px] font-medium rounded-[3px] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              scaleMode === 'quantile'
                                ? 'bg-[#6b1024] text-white'
                                : 'text-neutral-700 hover:text-neutral-900'
                            }`}
                          >
                            Quantis
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Active Tab Panel (fills remaining viewport height with zero outer page scroll) */}
            {safeActiveTab === 'mapa' && (
              <div className="flex-1 min-h-0 flex flex-col">
                {!dataLoading && !hasAnyData && (
                  <div className="mb-2 px-3.5 py-2 bg-[#faf4f5] border border-[#e5c6cd] rounded text-xs text-neutral-800 shrink-0">
                    Não foi possível carregar a base de dados estática. Recarregue a página ou
                    verifique se <code className="font-mono-num">public/data/brasil.json</code>{' '}
                    está publicado.
                  </div>
                )}

                <ChoroplethMap
                  geojson={geojson}
                  loading={mapLoading}
                  error={mapError}
                  level={level}
                  ufCode={activeUfCode || undefined}
                  bairroKind={bairrosGeo?.kind || null}
                  municipalMetric={level === 'MUN' ? focusedItem : undefined}
                  metricsMap={metricsMap}
                  municipalityNames={municipalityNames}
                  metricMode={metricMode}
                  scaleMode={scaleMode}
                  selectedCode={
                    level === 'BR'
                      ? selectedUfOnBr
                      : level === 'MUN' && bairrosGeo
                        ? selectedBairroCode
                        : focusedMunCode
                  }
                  availableUfs={availableUfs}
                  onRegionClick={handleRegionClick}
                  onRegionDoubleClick={handleRegionDoubleClick}
                  enableMunDrilldown={ENABLE_BAIRROS_DRILLDOWN}
                  onRetry={() => void loadMapView(level, activeUfCode, mapMunTarget)}
                  svgRefExternal={mapSvgRef}
                  onLegendTicksChange={setLegendTicks}
                  fillHeight
                />

                {level === 'MUN' && activeUfCode && focusedMunCode && (
                  <div className="shrink-0 max-h-[160px] overflow-y-auto mt-2">
                    <Suspense fallback={null}>
                      <MunicipalitySubdivisionsPanel
                        municipalityName={
                          municipalityNames[focusedMunCode] || focusedItem?.name || focusedMunCode
                        }
                        ufSigla={UF_BY_CODE[activeUfCode]?.sigla || activeUfCode}
                        code6={focusedMunCode}
                        bairrosGeo={bairrosGeo}
                        selectedBairroCode={selectedBairroCode}
                        onSelectBairro={(code) =>
                          setSelectedBairroCode((prev) => (prev === code ? null : code))
                        }
                        subdivisions={subdivisions}
                        loading={subdivisionsLoading}
                      />
                    </Suspense>
                  </div>
                )}

                {/* Pinned Export, Share Link & Citation Action Bar */}
                <div className="mt-2 pt-2 border-t border-[#ececec] flex flex-wrap items-center justify-between gap-2 px-0.5 shrink-0">
                  <div className="text-[11px] text-neutral-500 truncate max-w-full sm:max-w-[46%]">
                    {filtersSummary}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void handleExportMapPng()}
                      disabled={exportingPng || mapLoading}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:text-[#6b1024] bg-[#fafafa] border border-[#dcdcdc] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{exportingPng ? 'Gerando...' : 'Baixar PNG'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleExportCsv}
                      disabled={Object.keys(metricsMap).length === 0}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:text-[#6b1024] bg-[#fafafa] border border-[#dcdcdc] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Baixar CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyShareLink()}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-neutral-700 hover:text-[#6b1024] bg-[#fafafa] border border-[#dcdcdc] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {linkCopied ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700" />
                          <span className="text-emerald-700">Link copiado</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-3.5 h-3.5" />
                          <span>Copiar link</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAnalysisOpen(true)}
                      disabled={!hasAnyData}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold text-white bg-[#6b1024] hover:bg-[#550d1d] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Analisar recorte</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCitationOpen(true)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium text-[#6b1024] bg-[#faf4f5] border border-[#e5c6cd] hover:bg-[#f3e5e8] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5" />
                      <span>Como citar</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {safeActiveTab === 'perfil' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <DemographicProfileTab
                  optionCounts={dimensionAvailability.optionCounts}
                  rawTotal={activeScopeSummary.pontoCego.rawTotal}
                  hasActiveFilters={activeFilterCount > 0}
                  scopeTitle={scopeTitle}
                  periodLabel={periodLabel}
                  selectedYear={selectedYear}
                  fillHeight
                />
              </Suspense>
            )}

            {safeActiveTab === 'sazonalidade' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <SeasonalityChart
                  months={activeScopeSummary.months}
                  heatmapRows={heatmapRows}
                  scopeTitle={scopeTitle}
                  scopeCode={level === 'BR' ? selectedUfOnBr || 'BR' : activeUfCode || 'BR'}
                  isMunicipalScope={level !== 'BR' && Boolean(focusedMunCode)}
                  periodLabel={periodLabel}
                  filtersSummary={filtersSummary}
                  fillHeight
                />
              </Suspense>
            )}

            {safeActiveTab === 'ranking' && (
              <Suspense fallback={<TabLoadingFallback />}>
                <RankingTab
                  rankingTitle={rankingTitle}
                  ranking={ranking}
                  growthRanking={growthRanking}
                  growthBaseYear={growthBaseYear}
                  selectedYear={selectedYear}
                  periodLabel={periodLabel}
                  periodWindow={periodWindow}
                  metricMode={metricMode}
                  level={level}
                  focusedCode={level === 'BR' ? selectedUfOnBr : focusedMunCode}
                  filtersSummary={filtersSummary}
                  onSelectItemAndViewMap={(item) => {
                    handleSelectRankingItem(item);
                    setActiveTab('mapa');
                  }}
                />
              </Suspense>
            )}

            {safeActiveTab === 'comparador' && (
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                <Suspense fallback={<TabLoadingFallback />}>
                  <ComparatorSection
                    pinned={pinnedCompare}
                    onAdd={(item) =>
                      setPinnedCompare((prev) =>
                        prev.some((p) => p.id === item.id) || prev.length >= 3
                          ? prev
                          : [...prev, item],
                      )
                    }
                    onRemove={(id) => setPinnedCompare((prev) => prev.filter((p) => p.id !== id))}
                    brasilData={brasilData}
                    ufDataCache={ufDataByCode}
                    availableYears={availableYears}
                    selectedYear={selectedYear}
                    filters={filters}
                    metricMode={metricMode}
municipalityDirectory={municipalityDirectory}
                    onEnsureUfLoaded={handleEnsureUfLoaded}
                    filtersSummary={hasDemographicFilter ? filtersSummary : undefined}
                    onResetFilters={handleResetFilters}
                  />
                </Suspense>
              </div>
            )}

            {safeActiveTab === 'determinantes' && (
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                <Suspense fallback={<TabLoadingFallback />}>
                  <DeterminantsTab
                    brasilData={brasilData}
                    availableYears={availableYears}
                    selectedYear={selectedYear}
filters={filters}
                    filtersSummary={filtersSummary}
                    hasActiveFilters={hasDemographicFilter}
                    onResetFilters={handleResetFilters}
                  />
                </Suspense>
              </div>
            )}

            {safeActiveTab === 'metodologia' && (
              <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                <Suspense fallback={<TabLoadingFallback />}>
                  <MethodologySection
                    populationSourceNote={POPULATION_SOURCE_NOTE}
                    preliminaryYears={PRELIMINARY_YEARS}
                  />
                </Suspense>
              </div>
            )}
          </section>

          {/* Right Column: Persistent Dados Totais, Índice de Ponto Cego e Série Histórica */}
          {showSidebars && (
            <RightSidebar
              scopeTitle={scopeTitle}
              periodLabel={periodLabel}
              periodWindow={periodWindow}
              selectedYear={selectedYear}
              metricMode={metricMode}
              summary={{
                totalCount: activeScopeSummary.totalCount,
                population: activeScopeSummary.population,
                rate: activeScopeSummary.rate,
                isEstimated: activeScopeSummary.isEstimated,
                pontoCego: activeScopeSummary.pontoCego,
              }}
              benchmarkUf={benchmarkUf}
              benchmarkBr={benchmarkBr}
              timeSeries={timeSeries}
              canPinFocused={
                (level === 'BR' && Boolean(selectedUfOnBr)) ||
                (level !== 'BR' && Boolean(activeUfCode))
              }
highlightPulse={sidebarHighlight}
              onPinFocused={handlePinFocused}
              hasAnyData={hasAnyData}
              hasDemographicFilter={hasDemographicFilter}
            />
          )}
        </div>
      </main>

      <Footer />

      {/* Mobile Filters Slide-Over Drawer */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Filtros demográficos"
        >
          <div
            className="fixed inset-0 bg-neutral-900/45"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="relative w-[300px] max-w-[85vw] h-full bg-white shadow-xl z-10">
            <FilterPanel
              filters={filters}
              popSize={popSize}
              level={level}
              availableDimensions={availableDimensions}
              dimensionAvailability={dimensionAvailability}
              selectedYear={selectedYear}
              hasAnyData={hasAnyData}
              onChange={handleFilterChange}
              onPopSizeChange={setPopSize}
              onReset={handleResetFilters}
              isDrawer
              onCloseDrawer={() => setMobileFiltersOpen(false)}
              onOpenMethodology={() => setActiveTab('metodologia')}
            />
          </div>
        </div>
      )}

      {/* Citation Modal */}
      {citationOpen && (
        <Suspense fallback={null}>
          <CitationModal
            isOpen={citationOpen}
            onClose={() => setCitationOpen(false)}
            scopeTitle={scopeTitle}
            periodLabel={periodLabel}
            filtersSummary={filtersSummary}
            shareUrl={shareUrl}
          />
        </Suspense>
      )}
      {/* Changelog / Patch Notes Modal */}
      {changelogOpen && (
        <Suspense fallback={null}>
          <ChangelogModal
            isOpen={changelogOpen}
            onClose={() => setChangelogOpen(false)}
          />
        </Suspense>
      )}
      {/* About Modal */}
      {aboutOpen && (
        <Suspense fallback={null}>
          <AboutModal
            isOpen={aboutOpen}
            onClose={() => setAboutOpen(false)}
          />
        </Suspense>
      )}
      {/* Analysis Modal */}
      {analysisOpen && (
        <Suspense fallback={null}>
          <AnalysisModal
            isOpen={analysisOpen}
            onClose={() => setAnalysisOpen(false)}
            snapshot={analysisSnapshot}
          />
        </Suspense>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DashboardApp />
    </ErrorBoundary>
  );
}
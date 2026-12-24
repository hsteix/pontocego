import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  FileSpreadsheet,
  Link2,
  Search,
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
  checkIsAdminUser,
  collectAvailableYears,
  EMPTY_MANIFEST,
  fetchBrasilAllYears,
  fetchManifest,
  fetchUfMunicipalData,
  mergeYearlyRecordMaps,
} from './lib/dataService';
import {
  exportFilteredCsv,
  exportMapPng,
  formatFiltersSummary,
} from './lib/exportUtils';
import { auth, BOOTSTRAPPED_OWNER_EMAIL } from './lib/firebase';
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
import {
  BreakdownDimensionKey,
  ComparatorItem,
  DEFAULT_YEARS,
  FilterState,
  INITIAL_FILTERS,
  LocalityRecord,
  Manifest,
  MetricMode,
  PeriodWindow,
  PopSizeBracket,
  ScaleMode,
  UF_BY_CODE,
} from './types/data';

// Code-splitting: abas secundárias e modais são baixados sob demanda
const AdminPanel = lazy(() =>
  import('./components/AdminPanel').then((m) => ({ default: m.AdminPanel })),
);
const CitationModal = lazy(() =>
  import('./components/CitationModal').then((m) => ({ default: m.CitationModal })),
);
const ComparatorSection = lazy(() =>
  import('./components/ComparatorSection').then((m) => ({ default: m.ComparatorSection })),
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
const ObservacoesTab = lazy(() =>
  import('./components/DashboardTabsPanel').then((m) => ({ default: m.ObservacoesTab })),
);

function TabLoadingFallback() {
  return (
    <div className="flex-1 min-h-[200px] flex items-center justify-center text-xs text-neutral-500">
      Carregando visualização...
    </div>
  );
}

// Feature flag: mantém toda a funcionalidade de bairros/subdivisões dentro do site, porém oculta por enquanto.
// Para reativar o duplo clique município → bairros e o botão "Ver divisões / bairros", altere para true.
const ENABLE_BAIRROS_DRILLDOWN = false;

function DashboardApp() {
  // Auth state
  const [user, setUser] = useState<User | null>(null);
  const [isAuthorizedAdmin, setIsAuthorizedAdmin] = useState(false);

  // Remote Firestore + bundled baseline data state
  const [builtinData, setBuiltinData] = useState<BuiltinDataset | null>(null);
  const [firestoreManifest, setFirestoreManifest] = useState<Manifest | null>(null);
  const [firestoreBrasilData, setFirestoreBrasilData] = useState<
    Record<number, Record<string, LocalityRecord>>
  >({});
  const [ufDataByCode, setUfDataByCode] = useState<
    Record<string, Record<number, Record<string, LocalityRecord>>>
  >({});
  const loadedRemoteUfsRef = useRef<Set<string>>(new Set());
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
  const [activeTab, setActiveTab] = useState<DashboardTabKey>('mapa');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [citationOpen, setCitationOpen] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [exportingPng, setExportingPng] = useState(false);
  const [sidebarHighlight, setSidebarHighlight] = useState(false);

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setIsAuthorizedAdmin(false);
        return;
      }
      if (
        nextUser.emailVerified &&
        nextUser.email?.toLowerCase() === BOOTSTRAPPED_OWNER_EMAIL.toLowerCase()
      ) {
        setIsAuthorizedAdmin(true);
        return;
      }
      if (nextUser.emailVerified) {
        const listed = await checkIsAdminUser(nextUser.uid);
        setIsAuthorizedAdmin(listed);
      } else {
        setIsAuthorizedAdmin(false);
      }
    });
    return unsub;
  }, []);

  // Load bundled full-Brazil JSON + Firestore manifest + Brasil data on boot
  useEffect(() => {
    let active = true;
    async function boot() {
      setDataLoading(true);
      try {
        const [builtin, m, br] = await Promise.all([
          loadBuiltinCsvDataset(),
          fetchManifest().catch((err) => {
            console.warn('Firestore manifest indisponível, usando base integrada:', err);
            return null;
          }),
          fetchBrasilAllYears().catch((err) => {
            console.warn('Firestore brasil_years indisponível, usando base integrada:', err);
            return {};
          }),
        ]);
        if (!active) return;

        if (builtin) {
          setBuiltinData(builtin);
          setUfDataByCode((prev) => ({ ...builtin.ufDataByCode, ...prev }));
        }
        setFirestoreManifest(m || EMPTY_MANIFEST);
        setFirestoreBrasilData(br);

        const mergedYears = collectAvailableYears({
          manifestYears: m?.years,
          brasilData: { ...(builtin?.brasilData || {}), ...br },
          availableUfs: { ...(builtin?.availableUfs || {}), ...(m?.availableUfs || {}) },
          extraYears: builtin?.years,
        });

        if (mergedYears.length > 0) {
          const urlYear = initialUrlState.year;
          const preferred =
            urlYear && mergedYears.includes(urlYear)
              ? urlYear
              : (m?.defaultYear ?? EMPTY_MANIFEST.defaultYear);
          setSelectedYear(
            mergedYears.includes(preferred) ? preferred : mergedYears[mergedYears.length - 1],
          );
        } else {
          setSelectedYear(DEFAULT_YEARS[DEFAULT_YEARS.length - 1]);
        }
        urlBootReadyRef.current = true;
      } catch (err) {
        console.error('Erro ao carregar dados iniciais:', err);
        if (active) setFirestoreManifest(EMPTY_MANIFEST);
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

  // Merge Firestore data on top of bundled JSON baseline (non-destructive per locality/field)
  const brasilData = useMemo<Record<number, Record<string, LocalityRecord>>>(() => {
    if (!builtinData) return firestoreBrasilData;
    return mergeYearlyRecordMaps(builtinData.brasilData, firestoreBrasilData);
  }, [builtinData, firestoreBrasilData]);

  const manifest = useMemo<Manifest>(() => {
    const base = firestoreManifest || EMPTY_MANIFEST;
    const mergedUfs = builtinData
      ? { ...builtinData.availableUfs, ...base.availableUfs }
      : base.availableUfs;
    const mergedDimensions = builtinData
      ? { ...builtinData.availableDimensions, ...base.availableDimensions }
      : base.availableDimensions;
    const years = collectAvailableYears({
      manifestYears: base.years,
      brasilData,
      availableUfs: mergedUfs,
      ufDataByCode,
      extraYears: builtinData?.years,
    });
    return {
      ...base,
      years,
      defaultYear:
        years.length > 0
          ? years.includes(base.defaultYear)
            ? base.defaultYear
            : years[years.length - 1]
          : base.defaultYear,
      availableUfs: mergedUfs,
      availableDimensions: mergedDimensions,
    };
  }, [builtinData, firestoreManifest, brasilData, ufDataByCode]);

  // Load IBGE GeoJSON + municipal names / subdivisions & static/Firestore data (on demand per UF)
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
          const hasRemoteUf = Boolean(firestoreManifest?.availableUfs?.[ufCode]);
          const [geo, names, staticUfData, remoteUfData] = await Promise.all([
            fetchIbgeMalha('UF', ufCode),
            fetchMunicipalityNames(ufCode),
            loadBuiltinUfDataset(ufCode),
            hasRemoteUf ? fetchUfMunicipalData(ufCode).catch(() => ({})) : Promise.resolve({}),
          ]);
          if (reqId !== mapRequestIdRef.current) return;
          setGeojson(geo);
          setMunicipalityNames(names);
          if (hasRemoteUf && Object.keys(remoteUfData).length > 0) {
            loadedRemoteUfsRef.current.add(ufCode);
          }
          const mergedUf = mergeYearlyRecordMaps(staticUfData, remoteUfData);
          if (Object.keys(mergedUf).length > 0) {
            setUfDataByCode((prev) => ({
              ...prev,
              [ufCode]: mergedUf,
            }));
          }
        } else {
          // Municipal detail view: prefer official IBGE Censo 2022 bairros/distritos/subdistritos polygons
          setSubdivisionsLoading(true);
          setSelectedBairroCode(null);
          const hasRemoteUf = Boolean(firestoreManifest?.availableUfs?.[ufCode]);
          const [names, code7, bairros, staticUfData, remoteUfData] = await Promise.all([
            fetchMunicipalityNames(ufCode),
            resolveMunicipalityCode7(ufCode, munCode),
            fetchMunicipalityBairros(munCode),
            loadBuiltinUfDataset(ufCode),
            hasRemoteUf && !loadedRemoteUfsRef.current.has(ufCode)
              ? fetchUfMunicipalData(ufCode).catch(() => ({}))
              : Promise.resolve({}),
          ]);
          if (reqId !== mapRequestIdRef.current) return;
          setMunicipalityNames(names);
          if (hasRemoteUf && Object.keys(remoteUfData).length > 0) {
            loadedRemoteUfsRef.current.add(ufCode);
          }
          const mergedUf = mergeYearlyRecordMaps(staticUfData, remoteUfData);
          if (Object.keys(mergedUf).length > 0) {
            setUfDataByCode((prev) => ({
              ...prev,
              [ufCode]: mergedUf,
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
    [firestoreManifest],
  );

  const mapMunTarget = level === 'MUN' ? focusedMunCode : null;

  useEffect(() => {
    void loadMapView(level, activeUfCode, mapMunTarget);
  }, [level, activeUfCode, mapMunTarget, loadMapView]);

  const availableYears = useMemo(() => {
    const detected = collectAvailableYears({
      manifestYears: manifest?.years,
      brasilData,
      availableUfs: manifest?.availableUfs,
      ufDataByCode,
      extraYears: builtinData?.years,
    });
    return detected.length > 0 ? detected : DEFAULT_YEARS;
  }, [manifest, brasilData, ufDataByCode, builtinData]);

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
    Object.keys(brasilData).length > 0 ||
    Object.keys(manifest?.availableUfs || {}).length > 0;

  const activeFilterCount =
    getActiveFilters(filters).reduce((acc, f) => acc + f.values.length, 0) +
    (level === 'UF' ? popSize.length : 0);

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
      const hasRemote = Boolean(firestoreManifest?.availableUfs?.[ufCode]);
      const needRemote = hasRemote && !loadedRemoteUfsRef.current.has(ufCode);
      const needStatic = !ufDataByCode[ufCode];
      if (!needRemote && !needStatic) return;

      void Promise.all([
        loadBuiltinUfDataset(ufCode),
        needRemote ? fetchUfMunicipalData(ufCode).catch(() => ({})) : Promise.resolve({}),
      ]).then(([staticData, remoteData]) => {
        if (needRemote) loadedRemoteUfsRef.current.add(ufCode);
        const merged = mergeYearlyRecordMaps(staticData, remoteData);
        if (Object.keys(merged).length > 0) {
          setUfDataByCode((prev) => ({ ...prev, [ufCode]: merged }));
        }
      });
    },
    [ufDataByCode, firestoreManifest],
  );

  const handleDataUpdated = useCallback(
    (
      nextManifest: Manifest,
      nextBrasilData?: Record<number, Record<string, LocalityRecord>>,
      updatedUfCode?: string | string[],
    ) => {
      setFirestoreManifest(nextManifest);
      if (nextBrasilData) setFirestoreBrasilData(nextBrasilData);

      if (typeof updatedUfCode === 'string') {
        if (nextManifest.availableUfs?.[updatedUfCode]) {
          loadedRemoteUfsRef.current.delete(updatedUfCode);
          void Promise.all([
            loadBuiltinUfDataset(updatedUfCode),
            fetchUfMunicipalData(updatedUfCode, true),
          ]).then(([staticData, fresh]) => {
            loadedRemoteUfsRef.current.add(updatedUfCode);
            setUfDataByCode((prev) => ({
              ...prev,
              [updatedUfCode]: mergeYearlyRecordMaps(staticData, fresh),
            }));
          });
        } else {
          // Deleted from Firestore: revert to built-in JSON slice if present
          loadedRemoteUfsRef.current.delete(updatedUfCode);
          void loadBuiltinUfDataset(updatedUfCode).then((staticData) => {
            setUfDataByCode((prev) => {
              const copy = { ...prev };
              if (Object.keys(staticData).length > 0) {
                copy[updatedUfCode] = staticData;
              } else {
                delete copy[updatedUfCode];
              }
              return copy;
            });
          });
        }
      } else if (Array.isArray(updatedUfCode) && updatedUfCode.length > 0) {
        // After full-Brazil upload: invalidate remote flags so other UFs lazy-load fresh
        for (const c of updatedUfCode) {
          loadedRemoteUfsRef.current.delete(c);
        }
        if (activeUfCode && updatedUfCode.includes(activeUfCode)) {
          void Promise.all([
            loadBuiltinUfDataset(activeUfCode),
            fetchUfMunicipalData(activeUfCode, true),
          ]).then(([staticData, fresh]) => {
            loadedRemoteUfsRef.current.add(activeUfCode);
            setUfDataByCode((prev) => ({
              ...prev,
              [activeUfCode]: mergeYearlyRecordMaps(staticData, fresh),
            }));
          });
        }
      }

      const nextYears = collectAvailableYears({
        manifestYears: nextManifest.years,
        brasilData: nextBrasilData
          ? { ...(builtinData?.brasilData || {}), ...nextBrasilData }
          : brasilData,
        availableUfs: {
          ...(builtinData?.availableUfs || {}),
          ...nextManifest.availableUfs,
        },
        ufDataByCode,
        extraYears: builtinData?.years,
      });

      const prevMax = availableYears[availableYears.length - 1];
      const nextMax = nextYears[nextYears.length - 1];
      if (nextMax !== undefined && (prevMax === undefined || nextMax > prevMax)) {
        setSelectedYear(nextMax);
      } else if (nextYears.length > 0 && !nextYears.includes(selectedYear)) {
        setSelectedYear(nextYears[nextYears.length - 1]);
      }
    },
    [selectedYear, builtinData, activeUfCode, brasilData, ufDataByCode, availableYears],
  );

  const rawSliderIndex = availableYears.indexOf(selectedYear);
  const sliderIndex =
    rawSliderIndex >= 0 ? rawSliderIndex : Math.max(0, availableYears.length - 1);
  const minSliderYear = availableYears[0];
  const maxSliderYear = availableYears[availableYears.length - 1];

  const workspaceTabs: Array<{ key: DashboardTabKey; label: string }> = [
    { key: 'mapa', label: 'Mapa' },
    { key: 'sazonalidade', label: 'Sazonalidade' },
    { key: 'ranking', label: level === 'BR' ? 'Top 10 Estados' : 'Top 10 Municípios' },
    { key: 'observacoes', label: 'Observações' },
    {
      key: 'comparador',
      label: pinnedCompare.length > 0 ? `Comparador (${pinnedCompare.length})` : 'Comparador',
    },
    { key: 'metodologia', label: 'Metodologia' },
  ];

  const safeActiveTab: DashboardTabKey =
    activeTab === 'serie' || activeTab === 'pontoCego' ? 'mapa' : activeTab;
  const showSharedControls =
    safeActiveTab !== 'observacoes' &&
    safeActiveTab !== 'comparador' &&
    safeActiveTab !== 'metodologia';
  const isPreliminaryYear = (manifest?.preliminaryYears || [2025]).includes(selectedYear);

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden flex flex-col bg-white text-neutral-900">
      <Header
        onBrandClick={() => setActiveTab('mapa')}
        onOpenAdmin={() => setAdminOpen(true)}
        onOpenMobileFilters={() => setMobileFiltersOpen(true)}
        activeFilterCount={activeFilterCount}
        isAdminSignedIn={isAuthorizedAdmin}
      />

      <main className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto px-4 lg:px-5 py-2.5 flex flex-col">
        {/* Single-Viewport 3-Column Dashboard Shell: Exclusive Accordion Left + Tabbed Workspace Center + Fixed Summary Right */}
        <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-[238px_minmax(0,1fr)_278px] gap-3 lg:gap-4">
          {/* Left Column: Exclusive Accordion Filters (Desktop) */}
          <aside className="hidden lg:flex lg:flex-col min-h-0">
            <FilterPanel
              filters={filters}
              popSize={popSize}
              level={level}
              availableDimensions={manifest?.availableDimensions || {}}
              dimensionAvailability={dimensionAvailability}
              selectedYear={selectedYear}
              hasAnyData={hasAnyData}
              onChange={handleFilterChange}
              onPopSizeChange={setPopSize}
              onReset={handleResetFilters}
            />
          </aside>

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
                </div>
              )}

              {/* Active Tab Panel (fills remaining viewport height with zero outer page scroll) */}
              {safeActiveTab === 'mapa' && (
                <div className="flex-1 min-h-0 flex flex-col">
                  {!dataLoading && !hasAnyData && (
                    <div className="mb-2 px-3.5 py-2 bg-[#faf4f5] border border-[#e5c6cd] rounded text-xs text-neutral-800 flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <span>
                        Base limpa e pronta para receber seus arquivos. Dê duplo clique em qualquer
                        estado para explorar a malha do IBGE ou envie seu primeiro CSV/JSON.
                      </span>
                      <button
                        type="button"
                        onClick={() => setAdminOpen(true)}
                        className="text-xs font-semibold text-[#6b1024] underline whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Abrir Painel Admin
                      </button>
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
                    availableUfs={manifest?.availableUfs || {}}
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

              {safeActiveTab === 'sazonalidade' && (
                <Suspense fallback={<TabLoadingFallback />}>
                  <SeasonalityChart
                    months={activeScopeSummary.months}
                    heatmapRows={heatmapRows}
                    scopeTitle={scopeTitle}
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

              {safeActiveTab === 'observacoes' && (
                <Suspense fallback={<TabLoadingFallback />}>
                  <ObservacoesTab
                    selectedYear={selectedYear}
                    preliminaryYears={manifest?.preliminaryYears || [2025]}
                    populationSourceNote={
                      manifest?.populationSourceNote || EMPTY_MANIFEST.populationSourceNote || ''
                    }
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
                    />
                  </Suspense>
                </div>
              )}

              {safeActiveTab === 'metodologia' && (
                <div className="flex-1 min-h-0 overflow-y-auto pr-0.5">
                  <Suspense fallback={<TabLoadingFallback />}>
                    <MethodologySection
                      populationSourceNote={
                        manifest?.populationSourceNote || EMPTY_MANIFEST.populationSourceNote || ''
                      }
                    />
                  </Suspense>
                </div>
              )}
            </section>

            {/* Right Column: Persistent Dados Totais, Índice de Ponto Cego e Série Histórica */}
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
              onOpenAdmin={() => setAdminOpen(true)}
              hasAnyData={hasAnyData}
            />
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
              availableDimensions={manifest?.availableDimensions || {}}
              dimensionAvailability={dimensionAvailability}
              selectedYear={selectedYear}
              hasAnyData={hasAnyData}
              onChange={handleFilterChange}
              onPopSizeChange={setPopSize}
              onReset={handleResetFilters}
              isDrawer
              onCloseDrawer={() => setMobileFiltersOpen(false)}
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

      {/* Internal Admin Panel */}
      {adminOpen && (
        <Suspense fallback={null}>
          <AdminPanel
            isOpen={adminOpen}
            onClose={() => setAdminOpen(false)}
            user={user}
            isAuthorizedAdmin={isAuthorizedAdmin}
            manifest={firestoreManifest}
            brasilData={firestoreBrasilData}
            onDataUpdated={handleDataUpdated}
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
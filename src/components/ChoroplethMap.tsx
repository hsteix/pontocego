import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { Maximize2, Minus, Plus } from 'lucide-react';
import {
  AggregatedPeriodMetric,
  formatNumberBR,
  getMetricValue,
  getPontoCegoTier,
} from '../lib/aggregation';
import {
  fetchIbgeMalha,
  GeoFeature,
  GeoFeatureCollection,
  SubdivisionKind,
} from '../lib/ibge';
import { MetricMode, ScaleMode, UF_BY_CODE } from '../types/data';

interface ChoroplethMapProps {
  geojson: GeoFeatureCollection | null;
  loading: boolean;
  error: string | null;
  level: 'BR' | 'UF' | 'MUN';
  ufCode?: string;
  bairroKind?: SubdivisionKind | null;
  municipalMetric?: AggregatedPeriodMetric;
  metricsMap: Record<string, AggregatedPeriodMetric>;
  municipalityNames: Record<string, string>;
  metricMode: MetricMode;
  scaleMode: ScaleMode;
  selectedCode: string | null;
  availableUfs: Record<string, { municipalCount: number; years: number[] }>;
  onRegionClick: (code: string, name: string) => void;
  onRegionDoubleClick?: (code: string, name: string) => void;
  enableMunDrilldown?: boolean;
  onRetry?: () => void;
  svgRefExternal?: React.MutableRefObject<SVGSVGElement | null>;
  onLegendTicksChange?: (ticks: number[]) => void;
  fillHeight?: boolean;
}

const WINE_STOPS = ['#f5f0f1', '#e4c2c9', '#be6d7e', '#8c263c', '#5a091b', '#1a0207'];
const wineInterpolator = d3.interpolateRgbBasis(WINE_STOPS);

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  code: string;
  name: string;
  metric: AggregatedPeriodMetric | undefined;
}

function computeFeatureZoomTransform(
  path: d3.GeoPath,
  feature: GeoFeature,
  width: number,
  height: number,
  paddingFactor = 0.72,
  maxScale = 14,
): d3.ZoomTransform {
  const [[x0, y0], [x1, y1]] = path.bounds(feature as unknown as d3.GeoPermissibleObjects);
  const dx = Math.max(1, x1 - x0);
  const dy = Math.max(1, y1 - y0);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const scale = Math.max(
    1,
    Math.min(maxScale, paddingFactor / Math.max(dx / width, dy / height)),
  );
  const translateX = width / 2 - scale * cx;
  const translateY = height / 2 - scale * cy;
  return d3.zoomIdentity.translate(translateX, translateY).scale(scale);
}

export function ChoroplethMap({
  geojson,
  loading,
  error,
  level,
  bairroKind = null,
  municipalMetric,
  metricsMap,
  municipalityNames,
  metricMode,
  scaleMode,
  selectedCode,
  availableUfs,
  onRegionClick,
  onRegionDoubleClick,
  enableMunDrilldown = true,
  onRetry,
  svgRefExternal,
  onLegendTicksChange,
  fillHeight = false,
}: ChoroplethMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const zoomBehaviorRef = useRef<d3.ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const pathGeneratorRef = useRef<d3.GeoPath | null>(null);
  const currentZoomKRef = useRef<number>(1);
  const isTransitioningStateRef = useRef<boolean>(false);
  const transitionTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);

  const [size, setSize] = useState<{ width: number; height: number }>({ width: 720, height: 520 });
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    code: '',
    name: '',
    metric: undefined,
  });

  // Compute color scale (Linear or Quantile)
  const { colorFn, maxValue, quantiles } = useMemo(() => {
    const vals: number[] = [];
    for (const item of Object.values(metricsMap)) {
      const v = getMetricValue(item, metricMode);
      if (v !== null && v >= 0) vals.push(v);
    }
    vals.sort((a, b) => a - b);

    if (vals.length === 0) {
      return {
        colorFn: () => '#ececec',
        maxValue: metricMode === 'rate' ? 15 : 100,
        quantiles: [] as number[],
      };
    }

    const maxV = Math.max(vals[vals.length - 1], 1);

    if (scaleMode === 'quantile' && vals.length >= 3) {
      const qScale = d3.scaleQuantile<string>().domain(vals).range(WINE_STOPS.slice(1));
      const breaks = [0, ...qScale.quantiles(), maxV];
      return {
        colorFn: (v: number) => (v === 0 ? '#f5f0f1' : qScale(v)),
        maxValue: maxV,
        quantiles: breaks,
      };
    }

    const linScale = d3.scaleSequential(wineInterpolator).domain([0, maxV]);
    return {
      colorFn: (v: number) => linScale(Math.max(0, Math.min(maxV, v))),
      maxValue: maxV,
      quantiles: [] as number[],
    };
  }, [metricsMap, metricMode, scaleMode]);

  const isSubdivisionMap = level === 'MUN' && Boolean(geojson && geojson.features.length > 1);

  // Refs for fresh data inside D3 event listeners without rebuilding SVG DOM
  const latestRef = useRef({
    level,
    isSubdivisionMap,
    metricsMap,
    municipalityNames,
    metricMode,
    colorFn,
    selectedCode,
    onRegionClick,
    onRegionDoubleClick,
    enableMunDrilldown,
  });
  latestRef.current = {
    level,
    isSubdivisionMap,
    metricsMap,
    municipalityNames,
    metricMode,
    colorFn,
    selectedCode,
    onRegionClick,
    onRegionDoubleClick,
    enableMunDrilldown,
  };

  const getCodeFromFeature = (feature: GeoFeature, activeLevel: 'BR' | 'UF' | 'MUN'): string => {
    const raw = String(feature.properties?.codarea ?? '');
    if (activeLevel === 'BR') return raw.slice(0, 2);
    if (activeLevel === 'UF') return raw.slice(0, 6);
    return raw; // Keep full bairro/distrito/subdistrito codarea unique on MUN view
  };

  const getNameFromFeature = (
    feature: GeoFeature,
    code: string,
    activeLevel: 'BR' | 'UF' | 'MUN',
    namesMap: Record<string, string>,
    fallback?: string,
  ): string => {
    if (activeLevel === 'MUN') {
      const propName = feature.properties?.name;
      if (typeof propName === 'string' && propName.trim()) return propName.trim();
      return namesMap[code.slice(0, 6)] || fallback || `Município ${code.slice(0, 6)}`;
    }
    if (activeLevel === 'BR') {
      return UF_BY_CODE[code]?.name || fallback || `UF ${code}`;
    }
    return namesMap[code] || fallback || `Município ${code}`;
  };

  const getBaseStrokeWidth = (
    activeLevel: 'BR' | 'UF' | 'MUN',
    isSelected: boolean,
    isSubdiv = false,
  ): number => {
    if (activeLevel === 'MUN' && isSubdiv) return isSelected ? 1.8 : 0.7;
    if (activeLevel === 'MUN') return 1.6;
    if (isSelected) return activeLevel === 'BR' ? 1.8 : 2;
    return activeLevel === 'BR' ? 0.9 : 0.45;
  };

  // Clear pending timers on unmount
  useEffect(() => {
    return () => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
      }
      if (clickTimerRef.current !== null) {
        window.clearTimeout(clickTimerRef.current);
      }
    };
  }, []);

  // Track responsive container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) {
        const nextW = Math.round(rect.width);
        const nextH = fillHeight
          ? Math.max(240, Math.round(rect.height || rect.width * 0.65))
          : Math.max(380, Math.min(590, Math.round(rect.height || rect.width * 0.78)));
        setSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH },
        );
      }
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [fillHeight]);

  // 1) Build SVG geometry & zoom behavior ONLY when geojson, size, or level changes
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !geojson || !geojson.features?.length) return;

    isTransitioningStateRef.current = false;
    currentZoomKRef.current = 1;

    const { width, height } = size;
    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`).attr('preserveAspectRatio', 'xMidYMid meet');

    const g = svg.append('g').attr('class', 'map-zoom-layer');

    const pad = level === 'BR' ? 20 : 28;
    const projection = d3
      .geoMercator()
      .fitExtent(
        [
          [pad, pad],
          [width - pad, height - pad],
        ],
        geojson as unknown as d3.GeoPermissibleObjects,
      );
    const path = d3.geoPath().projection(projection);
    pathGeneratorRef.current = path;

    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 24])
      .on('zoom', (event) => {
        currentZoomKRef.current = event.transform.k;
        g.attr('transform', event.transform.toString());
      });

    zoomBehaviorRef.current = zoom;
    svg.call(zoom);
    // Disable default double-click zoom jump so clicks stay predictable
    svg.on('dblclick.zoom', null);

    g.selectAll<SVGPathElement, GeoFeature>('path.region')
      .data(geojson.features, (d) => String((d as GeoFeature).properties?.codarea ?? ''))
      .join('path')
      .attr('class', 'region')
      .attr('d', (d) => path(d as unknown as d3.GeoPermissibleObjects) || '')
      .attr('vector-effect', 'non-scaling-stroke')
      .attr('fill', (d) => {
        const cur = latestRef.current;
        const code = getCodeFromFeature(d, cur.level);
        if (cur.isSubdivisionMap) {
          return cur.selectedCode && code === cur.selectedCode ? '#8c263c' : '#eddce0';
        }
        const item = cur.level === 'MUN' ? cur.metricsMap[code.slice(0, 6)] : cur.metricsMap[code];
        const val = getMetricValue(item, cur.metricMode);
        if (val === null) return '#ececec';
        return cur.colorFn(val);
      })
      .attr('stroke', (d) => {
        const cur = latestRef.current;
        const code = getCodeFromFeature(d, cur.level);
        if (cur.selectedCode && code === cur.selectedCode) return '#1a0207';
        if (cur.isSubdivisionMap) return '#7d5e66';
        return cur.level === 'BR' ? '#6d6265' : '#9c9c9c';
      })
      .attr('stroke-width', (d) => {
        const cur = latestRef.current;
        const code = getCodeFromFeature(d, cur.level);
        const isSel = Boolean(cur.selectedCode && code === cur.selectedCode);
        return getBaseStrokeWidth(cur.level, isSel, cur.isSubdivisionMap);
      })
      .style('cursor', 'pointer')
      .style('transition', 'fill 220ms ease, opacity 160ms ease')
      .on('mouseenter', function (event, d) {
        if (isTransitioningStateRef.current) return;
        const cur = latestRef.current;
        const code = getCodeFromFeature(d, cur.level);
        const isSel = Boolean(cur.selectedCode && code === cur.selectedCode);
        const el = d3.select(this)
          .raise()
          .attr('stroke', '#1a0207')
          .attr('stroke-width', cur.level === 'BR' ? 1.8 : 1.35);
        if (cur.isSubdivisionMap && !isSel) {
          el.attr('fill', '#c98090');
        }
        const item = cur.level === 'MUN' ? cur.metricsMap[code.slice(0, 6)] : cur.metricsMap[code];
        const name = getNameFromFeature(d, code, cur.level, cur.municipalityNames, item?.name);
        setTooltip({
          visible: true,
          x: event.clientX,
          y: event.clientY,
          code,
          name,
          metric: item,
        });
      })
      .on('mousemove', (event, d) => {
        if (isTransitioningStateRef.current) return;
        const cur = latestRef.current;
        const code = getCodeFromFeature(d, cur.level);
        const item = cur.level === 'MUN' ? cur.metricsMap[code.slice(0, 6)] : cur.metricsMap[code];
        const name = getNameFromFeature(d, code, cur.level, cur.municipalityNames, item?.name);
        setTooltip({
          visible: true,
          x: event.clientX,
          y: event.clientY,
          code,
          name,
          metric: item,
        });
      })
      .on('mouseleave', function (_, d) {
        const cur = latestRef.current;
        const code = getCodeFromFeature(d, cur.level);
        const isSel = Boolean(cur.selectedCode && code === cur.selectedCode);
        const el = d3.select(this)
          .attr(
            'stroke',
            isSel ? '#1a0207' : cur.isSubdivisionMap ? '#7d5e66' : cur.level === 'BR' ? '#6d6265' : '#9c9c9c',
          )
          .attr('stroke-width', getBaseStrokeWidth(cur.level, isSel, cur.isSubdivisionMap));
        if (cur.isSubdivisionMap) {
          el.attr('fill', isSel ? '#8c263c' : '#eddce0');
        }
        setTooltip((prev) => ({ ...prev, visible: false }));
      })
      .on('click', (event, d) => {
        event.stopPropagation();
        if (isTransitioningStateRef.current) return;
        const cur = latestRef.current;
        if (cur.level === 'MUN' && !cur.isSubdivisionMap) return;
        const code = getCodeFromFeature(d, cur.level);
        const item = cur.level === 'MUN' ? cur.metricsMap[code.slice(0, 6)] : cur.metricsMap[code];
        const name = getNameFromFeature(d, code, cur.level, cur.municipalityNames, item?.name);

        if (cur.level === 'MUN' && cur.isSubdivisionMap) {
          cur.onRegionClick(code, name);
          return;
        }

        if (cur.level === 'UF' && !cur.enableMunDrilldown) {
          cur.onRegionClick(code, name);
          return;
        }

        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
        }
        // Debounce single click slightly so double-click drills down cleanly without toggling off
        clickTimerRef.current = window.setTimeout(() => {
          clickTimerRef.current = null;
          if (!isTransitioningStateRef.current) {
            cur.onRegionClick(code, name);
          }
        }, 210);
      })
      .on('dblclick', (event, d) => {
        event.stopPropagation();
        if (clickTimerRef.current !== null) {
          window.clearTimeout(clickTimerRef.current);
          clickTimerRef.current = null;
        }
        if (isTransitioningStateRef.current) return;
        const cur = latestRef.current;
        if (
          cur.level === 'MUN' ||
          (cur.level === 'UF' && !cur.enableMunDrilldown) ||
          !cur.onRegionDoubleClick
        ) {
          return;
        }
        const code = getCodeFromFeature(d, cur.level);
        const item = cur.metricsMap[code];
        const name = getNameFromFeature(d, code, cur.level, cur.municipalityNames, item?.name);

        isTransitioningStateRef.current = true;
        setTooltip((prev) => ({ ...prev, visible: false }));
        if (cur.level === 'BR') {
          void fetchIbgeMalha('UF', code).catch(() => null);
        }

        const targetTransform = computeFeatureZoomTransform(
          path,
          d,
          width,
          height,
          0.78,
          cur.level === 'BR' ? 10 : 16,
        );
        svg
          .transition()
          .duration(400)
          .ease(d3.easeCubicInOut)
          .call(zoom.transform, targetTransform);

        if (transitionTimerRef.current !== null) {
          window.clearTimeout(transitionTimerRef.current);
        }
        transitionTimerRef.current = window.setTimeout(() => {
          cur.onRegionDoubleClick?.(code, name);
          isTransitioningStateRef.current = false;
        }, 360);
      });

    // Subtle fade-in whenever switching between Brazil and a State
    g.style('opacity', 0).transition().duration(260).ease(d3.easeCubicOut).style('opacity', 1);
  }, [geojson, size, level]);

  // 2) Update fill & selection stroke smoothly WITHOUT resetting zoom transform
  useEffect(() => {
    const svgEl = svgRef.current;
    if (!svgEl || !geojson || !geojson.features?.length) return;

    const svg = d3.select(svgEl);
    const sel = svg.selectAll<SVGPathElement, GeoFeature>('g.map-zoom-layer path.region');

    sel
      .attr('fill', (d) => {
        const code = getCodeFromFeature(d, level);
        if (isSubdivisionMap) {
          return selectedCode && code === selectedCode ? '#8c263c' : '#eddce0';
        }
        const item = level === 'MUN' ? metricsMap[code.slice(0, 6)] : metricsMap[code];
        const val = getMetricValue(item, metricMode);
        if (val === null) return '#ececec';
        return colorFn(val);
      })
      .attr('stroke', (d) => {
        const code = getCodeFromFeature(d, level);
        if (selectedCode && code === selectedCode) return '#1a0207';
        if (isSubdivisionMap) return '#7d5e66';
        return level === 'BR' ? '#6d6265' : '#9c9c9c';
      })
      .attr('stroke-width', (d) => {
        const code = getCodeFromFeature(d, level);
        const isSel = Boolean(selectedCode && code === selectedCode);
        return getBaseStrokeWidth(level, isSel, isSubdivisionMap);
      });

    if (selectedCode) {
      sel.filter((d) => getCodeFromFeature(d, level) === selectedCode).raise();
    }
  }, [geojson, level, isSubdivisionMap, metricsMap, metricMode, colorFn, selectedCode]);

  // 3) Smoothly zoom to selected municipality OR bairro (or zoom back out when cleared)
  useEffect(() => {
    const svgEl = svgRef.current;
    const zoom = zoomBehaviorRef.current;
    const path = pathGeneratorRef.current;
    if (!svgEl || !zoom || !path || !geojson || !geojson.features?.length) return;
    if (level !== 'UF' && !isSubdivisionMap) return;

    const svg = d3.select(svgEl);
    if (!selectedCode) {
      svg
        .transition()
        .duration(460)
        .ease(d3.easeCubicOut)
        .call(zoom.transform, d3.zoomIdentity);
      return;
    }

    const targetFeature = geojson.features.find(
      (f) => getCodeFromFeature(f, level) === selectedCode,
    );
    if (!targetFeature) return;

    const transform = computeFeatureZoomTransform(
      path,
      targetFeature,
      size.width,
      size.height,
      0.66,
      14,
    );
    svg
      .transition()
      .duration(520)
      .ease(d3.easeCubicOut)
      .call(zoom.transform, transform);
  }, [geojson, size, level, isSubdivisionMap, selectedCode]);

  const handleZoom = (factor: number) => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(220)
      .call(zoomBehaviorRef.current.scaleBy, factor);
  };

  const handleResetZoom = () => {
    if (!svgRef.current || !zoomBehaviorRef.current) return;
    d3.select(svgRef.current)
      .transition()
      .duration(340)
      .ease(d3.easeCubicOut)
      .call(zoomBehaviorRef.current.transform, d3.zoomIdentity);
  };

  const hasData = Object.keys(metricsMap).length > 0;
  const legendTicks = useMemo(() => {
    if (scaleMode === 'quantile' && quantiles.length >= 2) {
      return quantiles;
    }
    const steps = 6;
    return Array.from({ length: steps + 1 }, (_, i) => (maxValue * i) / steps);
  }, [scaleMode, quantiles, maxValue]);

  useEffect(() => {
    onLegendTicksChange?.(legendTicks);
  }, [legendTicks, onLegendTicksChange]);

  return (
    <div className={fillHeight ? 'relative flex flex-col flex-1 min-h-0' : 'relative flex flex-col'}>
      <div
        ref={containerRef}
        className={
          fillHeight
            ? 'relative w-full h-[360px] sm:h-[420px] lg:h-auto lg:flex-1 lg:min-h-0 flex items-center justify-center overflow-hidden rounded-md bg-white'
            : 'relative w-full h-[380px] sm:h-[470px] lg:h-[530px] flex items-center justify-center overflow-hidden rounded-md bg-white'
        }
      >
        {loading && (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-white/80">
            <div className="flex flex-col items-center gap-2">
              <div className="w-7 h-7 rounded-full border-2 border-[#e5c6cd] border-t-[#6b1024] animate-spin" />
              <span className="text-xs text-neutral-600">Carregando malha oficial do IBGE...</span>
            </div>
          </div>
        )}

        {error && !loading && (
          <div className="p-6 text-center max-w-sm">
            <p className="text-sm text-neutral-700 mb-3">{error}</p>
            {onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="px-3.5 py-2 text-xs font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded cursor-pointer"
              >
                Tentar novamente
              </button>
            )}
          </div>
        )}

        <svg
          ref={(el) => {
            svgRef.current = el;
            if (svgRefExternal) svgRefExternal.current = el;
          }}
          className="w-full h-full block select-none touch-none"
          role="img"
          aria-label={
            level === 'BR'
              ? 'Mapa coroplético do Brasil por unidade federativa'
              : 'Mapa coroplético estadual por município'
          }
        />

        {/* Subtle zoom controls */}
        {geojson && !error && (
          <div className="absolute top-3 right-3 z-10 flex flex-col gap-1">
            <button
              type="button"
              onClick={() => handleZoom(1.4)}
              className="w-8 h-8 flex items-center justify-center bg-white/95 border border-[#e0e0e0] rounded text-neutral-700 hover:bg-[#f4f4f4] hover:text-[#6b1024] transition-colors cursor-pointer"
              aria-label="Aumentar zoom"
              title="Aumentar zoom"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => handleZoom(0.7)}
              className="w-8 h-8 flex items-center justify-center bg-white/95 border border-[#e0e0e0] rounded text-neutral-700 hover:bg-[#f4f4f4] hover:text-[#6b1024] transition-colors cursor-pointer"
              aria-label="Reduzir zoom"
              title="Reduzir zoom"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleResetZoom}
              className="w-8 h-8 flex items-center justify-center bg-white/95 border border-[#e0e0e0] rounded text-neutral-700 hover:bg-[#f4f4f4] hover:text-[#6b1024] transition-colors cursor-pointer"
              aria-label="Ajustar enquadramento"
              title="Ajustar enquadramento"
            >
              <Maximize2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Horizontal continuous wine legend bar (or official subdivision note on MUN) */}
      <div className={fillHeight ? 'mt-1.5 px-2 sm:px-6 shrink-0' : 'mt-2 px-2 sm:px-6'}>
        {isSubdivisionMap ? (
          <div className="flex flex-wrap items-center justify-between gap-2 py-1.5 px-3 bg-[#fafafa] border border-[#e8e8e8] rounded text-[11px] text-neutral-600">
            <div className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-[2px] bg-[#eddce0] border border-[#7d5e66]" />
              <span>
                {bairroKind === 'd'
                  ? 'Distritos oficiais (IBGE Censo 2022)'
                  : bairroKind === 's'
                    ? 'Subdistritos / Regiões oficiais (IBGE Censo 2022)'
                    : 'Bairros oficiais (IBGE Censo 2022)'}
              </span>
            </div>
            <span className="text-neutral-500">
              SIM/DATASUS publica apenas o total municipal (sem divisão por bairro)
            </span>
          </div>
        ) : scaleMode === 'quantile' && hasData ? (
          <div>
            <div className="flex h-2.5 w-full rounded-[2px] overflow-hidden border border-[#e5e5e5]">
              {WINE_STOPS.slice(1).map((color, idx) => (
                <div key={idx} className="flex-1 h-full" style={{ backgroundColor: color }} />
              ))}
            </div>
            <div className="flex justify-between mt-1.5 text-[10px] sm:text-[11px] text-neutral-500 font-mono-num">
              {legendTicks.map((t, i) => (
                <span key={i}>{formatNumberBR(t, metricMode === 'rate' ? 1 : 0)}</span>
              ))}
            </div>
          </div>
        ) : (
          <div>
            <div
              className="h-2.5 w-full rounded-[2px] border border-[#e5e5e5]"
              style={{
                background: hasData
                  ? `linear-gradient(to right, ${WINE_STOPS.join(', ')})`
                  : '#ececec',
              }}
            />
            <div className="flex justify-between mt-1.5 text-[10px] sm:text-[11px] text-neutral-500 font-mono-num">
              {hasData ? (
                legendTicks.map((t, i) => (
                  <span key={i}>{formatNumberBR(t, metricMode === 'rate' ? 1 : 0)}</span>
                ))
              ) : (
                <>
                  <span>Sem dados carregados</span>
                  <span>
                    {metricMode === 'rate' ? 'Taxa por 100 mil hab.' : 'Números absolutos'}
                  </span>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Interactive Tooltip */}
      {tooltip.visible && (
        <div
          className="fixed z-50 pointer-events-none bg-neutral-900/95 text-white rounded px-3 py-2 shadow-lg max-w-[250px]"
          style={{
            left: Math.min(tooltip.x + 14, window.innerWidth - 266),
            top: Math.max(12, tooltip.y - 10),
          }}
        >
          <div className="font-display text-xs font-semibold leading-snug">{tooltip.name}</div>
          <div className="text-[11px] text-neutral-300 font-mono-num">
            {isSubdivisionMap
              ? `${bairroKind === 'd' ? 'Distrito' : bairroKind === 's' ? 'Subdistrito' : 'Bairro'} · IBGE ${tooltip.code}`
              : `IBGE ${tooltip.code}`}
          </div>
          {isSubdivisionMap ? (
            <div className="mt-1.5 pt-1.5 border-t border-white/15 space-y-1 text-[11px]">
              <div className="text-neutral-200 leading-snug">
                Limite oficial do IBGE (Censo 2022). Dados SIM/DATASUS são agregados pelo município.
              </div>
              {municipalMetric && municipalMetric.rate !== null && (
                <div className="flex justify-between gap-3 font-mono-num text-[10.5px] text-neutral-300 pt-0.5">
                  <span>Taxa municipal:</span>
                  <span className="font-semibold text-[#f3b6c2]">
                    {formatNumberBR(municipalMetric.rate, 2)}/100 mil
                  </span>
                </div>
              )}
            </div>
          ) : tooltip.metric && tooltip.metric.yearsWithData > 0 && !tooltip.metric.hasMissingDimension ? (
            <div className="mt-1.5 space-y-0.5 text-[11px] font-mono-num border-t border-white/15 pt-1.5">
              <div className="flex justify-between gap-4">
                <span className="text-neutral-300">Registros:</span>
                <span className="font-medium">
                  {formatNumberBR(tooltip.metric.totalCount, tooltip.metric.yearsWithData > 1 ? 1 : 0)}
                </span>
              </div>
              {tooltip.metric.population > 0 && (
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-300">População:</span>
                  <span>{formatNumberBR(tooltip.metric.population, 0)}</span>
                </div>
              )}
              {tooltip.metric.rate !== null && (
                <div className="flex justify-between gap-4">
                  <span className="text-neutral-300">Taxa/100 mil:</span>
                  <span className="font-semibold text-[#f3b6c2]">
                    {formatNumberBR(tooltip.metric.rate, 2)}
                  </span>
                </div>
              )}
              {(() => {
                const pc = tooltip.metric.pontoCego;
                const pct = pc?.hasExactLacuna && pc.lacunaPct !== null ? pc.lacunaPct : pc?.compositePct;
                if (pct === null || pct === undefined) return null;
                return (
                  <div className="flex justify-between gap-4 pt-0.5 border-t border-white/10">
                    <span className="text-neutral-300">Ponto Cego:</span>
                    <span className="font-medium text-neutral-100">
                      {formatNumberBR(pct, 1)}% ({getPontoCegoTier(pct).label})
                    </span>
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="mt-1 text-[11px] text-neutral-300">
              {tooltip.metric?.hasMissingDimension
                ? 'Sem recorte para o filtro ativo'
                : 'Sem dados carregados'}
            </div>
          )}
          {level === 'BR' ? (
            <div className="mt-1.5 text-[10px] text-neutral-400">
              {availableUfs[tooltip.code]
                ? `Clique p/ dados · Duplo clique p/ abrir ${availableUfs[tooltip.code].municipalCount} municípios`
                : 'Clique p/ dados · Duplo clique p/ abrir municípios'}
            </div>
          ) : level === 'UF' ? (
            <div className="mt-1.5 text-[10px] text-neutral-400">
              {enableMunDrilldown
                ? selectedCode === tooltip.code
                  ? 'Duplo clique p/ abrir bairros/divisões (IBGE)'
                  : 'Clique p/ zoom · Duplo clique p/ abrir bairros/divisões'
                : selectedCode === tooltip.code
                  ? 'Clique p/ ver o estado inteiro'
                  : 'Clique p/ zoom e dados do município'}
            </div>
          ) : isSubdivisionMap ? (
            <div className="mt-1.5 text-[10px] text-neutral-400">
              {selectedCode === tooltip.code
                ? 'Clique p/ ver o município inteiro'
                : 'Clique p/ dar zoom nesta subdivisão'}
            </div>
          ) : (
            <div className="mt-1.5 text-[10px] text-neutral-400">
              Limite oficial do município (IBGE)
            </div>
          )}
        </div>
      )}
    </div>
  );
}

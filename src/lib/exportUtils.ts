import {
  AggregatedPeriodMetric,
  formatNumberBR,
  getActiveFilters,
  getPontoCegoTier,
  GrowthRankingItem,
} from './aggregation';
import { FilterState, MetricMode, MONTH_LABELS, ScaleMode, UF_BY_CODE } from '../types/data';
import type { YearMonthRow } from './aggregation';

const WINE_STOPS = ['#f5f0f1', '#e4c2c9', '#be6d7e', '#8c263c', '#5a091b', '#1a0207'];

export function formatFiltersSummary(
  filters: FilterState,
  popSizeLabel?: string,
): string {
  const parts: string[] = [];
  const labelMap: Record<string, string> = {
    genero: 'Gênero',
    faixaEtaria: 'Idade',
    racial: 'Raça/Cor',
    estciv: 'Estado Civil',
    esc2010: 'Escolaridade',
    lococor: 'Local',
    renda: 'Renda',
    moradia: 'Moradia',
    identidadeGenero: 'Id. Gênero',
    antecedentes: 'Antecedentes',
  };
  for (const f of getActiveFilters(filters)) {
    parts.push(`${labelMap[f.key] || f.key}: ${f.values.join(' + ')}`);
  }
  if (popSizeLabel && popSizeLabel !== 'Todos os portes') {
    parts.push(`Porte: ${popSizeLabel}`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'Todos os registros (sem recorte demográfico)';
}

function triggerDownload(url: string, filename: string): void {
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

/**
 * Exports the currently rendered D3 SVG choropleth map to a crisp 2x PNG image
 * with title, active filters, legend bar, and source credit.
 */
export async function exportMapPng(params: {
  svgElement: SVGSVGElement | null;
  title: string;
  periodLabel: string;
  metricMode: MetricMode;
  scaleMode: ScaleMode;
  filtersSummary: string;
  legendTicks: number[];
  hasData: boolean;
}): Promise<boolean> {
  const {
    svgElement,
    title,
    periodLabel,
    metricMode,
    scaleMode,
    filtersSummary,
    legendTicks,
    hasData,
  } = params;
  if (!svgElement) return false;

  const viewBox = svgElement.viewBox?.baseVal;
  const mapW = viewBox && viewBox.width > 0 ? viewBox.width : svgElement.clientWidth || 720;
  const mapH = viewBox && viewBox.height > 0 ? viewBox.height : svgElement.clientHeight || 520;

  // Clone SVG and ensure explicit xmlns + width/height so browser decodes cleanly
  const clone = svgElement.cloneNode(true) as SVGSVGElement;
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  clone.setAttribute('width', String(mapW));
  clone.setAttribute('height', String(mapH));
  const serializer = new XMLSerializer();
  const svgStr = serializer.serializeToString(clone);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Falha ao renderizar o mapa para imagem.'));
      i.src = svgUrl;
    });

    const scale = 2;
    const padX = 40;
    const headerH = 92;
    const legendH = 56;
    const footerH = 44;
    const canvasW = Math.max(840, Math.round(mapW + padX * 2));
    const renderMapW = canvasW - padX * 2;
    const renderMapH = Math.round((mapH / mapW) * renderMapW);
    const canvasH = headerH + renderMapH + legendH + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = canvasW * scale;
    canvas.height = canvasH * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;

    ctx.scale(scale, scale);

    // Background
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvasW, canvasH);

    // Top thin wine bar
    ctx.fillStyle = '#6b1024';
    ctx.fillRect(0, 0, canvasW, 5);

    // Title
    ctx.fillStyle = '#171717';
    ctx.font = '700 22px "Plus Jakarta Sans", system-ui, sans-serif';
    const metricLabel =
      metricMode === 'rate' ? 'Taxa por 100 mil hab.' : 'Registros absolutos';
    ctx.fillText(`${title} — ${metricLabel}`, padX, 40);

    // Subtitle (period + scale + filters)
    ctx.fillStyle = '#525252';
    ctx.font = '400 12.5px "Public Sans", system-ui, sans-serif';
    const scaleLabel = scaleMode === 'quantile' ? 'Escala por quantis' : 'Escala linear';
    const subLine = `${periodLabel} · ${scaleLabel} · ${filtersSummary}`;
    ctx.fillText(subLine.slice(0, 125), padX, 64);

    // Divider line
    ctx.strokeStyle = '#ececec';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padX, headerH - 10);
    ctx.lineTo(canvasW - padX, headerH - 10);
    ctx.stroke();

    // Map SVG
    ctx.drawImage(img, padX, headerH, renderMapW, renderMapH);

    // Legend bar
    const legY = headerH + renderMapH + 14;
    const legW = Math.min(540, renderMapW);
    const legX = (canvasW - legW) / 2;
    const barH = 12;

    if (hasData) {
      if (scaleMode === 'quantile' && legendTicks.length >= 2) {
        const stops = WINE_STOPS.slice(1);
        const segW = legW / stops.length;
        stops.forEach((c, idx) => {
          ctx.fillStyle = c;
          ctx.fillRect(legX + idx * segW, legY, segW, barH);
        });
      } else {
        const grad = ctx.createLinearGradient(legX, 0, legX + legW, 0);
        WINE_STOPS.forEach((c, idx) => {
          grad.addColorStop(idx / (WINE_STOPS.length - 1), c);
        });
        ctx.fillStyle = grad;
        ctx.fillRect(legX, legY, legW, barH);
      }
      ctx.strokeStyle = '#dcdcdc';
      ctx.strokeRect(legX, legY, legW, barH);

      ctx.fillStyle = '#525252';
      ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      const decimals = metricMode === 'rate' ? 1 : 0;
      legendTicks.forEach((t, i) => {
        const x =
          legendTicks.length > 1
            ? legX + (i / (legendTicks.length - 1)) * legW
            : legX + legW / 2;
        ctx.fillText(formatNumberBR(t, decimals), x, legY + barH + 16);
      });
      ctx.textAlign = 'left';
    }

    // Footer credit
    const footY = canvasH - 18;
    ctx.strokeStyle = '#ececec';
    ctx.beginPath();
    ctx.moveTo(padX, footY - 18);
    ctx.lineTo(canvasW - padX, footY - 18);
    ctx.stroke();

    ctx.fillStyle = '#525252';
    ctx.font = '500 11.5px "Public Sans", system-ui, sans-serif';
    ctx.fillText(
      'Fonte: SIM/DATASUS (Base dos Dados) via Observatório Ponto Cego',
      padX,
      footY,
    );
    ctx.textAlign = 'right';
    ctx.fillStyle = '#737373';
    ctx.fillText(
      `CID-10 X60–X84 · Gerado em ${new Date().toLocaleDateString('pt-BR')}`,
      canvasW - padX,
      footY,
    );
    ctx.textAlign = 'left';

    const safeName = title
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const pngUrl = canvas.toDataURL('image/png');
    triggerDownload(pngUrl, `ponto-cego-mapa-${safeName || 'brasil'}.png`);
    return true;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

/**
 * Exports seasonality data (monthly bar chart or year x month heatmap) to a crisp 2x PNG image.
 */
export function exportSeasonalityPng(params: {
  mode: 'bar' | 'heatmap';
  title: string;
  periodLabel: string;
  months: Record<string, number>;
  heatmapRows: YearMonthRow[];
  filtersSummary: string;
}): boolean {
  const { mode, title, periodLabel, months, heatmapRows, filtersSummary } = params;
  const scale = 2;
  const width = 920;
  const height = mode === 'bar' ? 420 : Math.max(360, 150 + heatmapRows.length * 24 + 60);

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = height * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  ctx.scale(scale, scale);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#6b1024';
  ctx.fillRect(0, 0, width, 5);

  const padX = 40;
  ctx.fillStyle = '#171717';
  ctx.font = '700 20px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `Sazonalidade (${mode === 'bar' ? 'Distribuição Mensal' : 'Heatmap Ano × Mês'}) — ${title}`,
    padX,
    40,
  );
  ctx.fillStyle = '#525252';
  ctx.font = '400 12px "Public Sans", system-ui, sans-serif';
  ctx.fillText(`${periodLabel} · ${filtersSummary}`.slice(0, 120), padX, 62);

  if (mode === 'bar') {
    const vals = MONTH_LABELS.map((_, idx) => months[String(idx + 1).padStart(2, '0')] ?? 0);
    const maxV = Math.max(1, ...vals);
    const chartX = padX + 46;
    const chartY = 98;
    const chartW = width - chartX - padX;
    const chartH = 230;
    const step = chartW / 12;
    const barW = step * 0.62;

    ctx.strokeStyle = '#ececec';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i += 1) {
      const y = chartY + chartH - (chartH * i) / 4;
      ctx.beginPath();
      ctx.moveTo(chartX, y);
      ctx.lineTo(chartX + chartW, y);
      ctx.stroke();
      ctx.fillStyle = '#737373';
      ctx.font = '400 10.5px "IBM Plex Mono", ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.fillText(formatNumberBR((maxV * i) / 4, 0), chartX - 8, y + 4);
    }

    ctx.textAlign = 'center';
    vals.forEach((v, idx) => {
      const bh = (v / maxV) * chartH;
      const x = chartX + idx * step + (step - barW) / 2;
      const y = chartY + chartH - bh;
      ctx.fillStyle = v === maxV ? '#4a0616' : '#6b1024';
      ctx.fillRect(x, y, barW, bh);

      ctx.fillStyle = '#262626';
      ctx.font = '500 10px "IBM Plex Mono", ui-monospace, monospace';
      if (v > 0) ctx.fillText(formatNumberBR(v, 0), x + barW / 2, y - 5);

      ctx.fillStyle = '#525252';
      ctx.font = '500 11px "Public Sans", system-ui, sans-serif';
      ctx.fillText(MONTH_LABELS[idx], x + barW / 2, chartY + chartH + 18);
    });
    ctx.textAlign = 'left';
  } else {
    const startX = padX + 54;
    const startY = 104;
    const gridW = width - startX - padX;
    const cellW = gridW / 12;
    const cellH = 22;

    let maxCell = 1;
    heatmapRows.forEach((r) => {
      Object.values(r.months).forEach((v) => {
        if (v > maxCell) maxCell = v;
      });
    });

    ctx.textAlign = 'center';
    ctx.fillStyle = '#525252';
    ctx.font = '600 11px "Public Sans", system-ui, sans-serif';
    MONTH_LABELS.forEach((m, i) => {
      ctx.fillText(m, startX + i * cellW + cellW / 2, startY - 10);
    });

    heatmapRows.forEach((row, rIdx) => {
      const y = startY + rIdx * (cellH + 2);
      ctx.textAlign = 'right';
      ctx.fillStyle = '#404040';
      ctx.font = '500 11px "IBM Plex Mono", ui-monospace, monospace';
      ctx.fillText(String(row.year), startX - 10, y + cellH / 2 + 4);

      MONTH_LABELS.forEach((_, mIdx) => {
        const key = String(mIdx + 1).padStart(2, '0');
        const val = row.months[key] ?? 0;
        const ratio = Math.min(1, val / maxCell);
        const stopIdx = Math.min(
          WINE_STOPS.length - 1,
          Math.floor(ratio * (WINE_STOPS.length - 1)),
        );
        ctx.fillStyle = val === 0 ? '#f4f4f5' : WINE_STOPS[stopIdx];
        const x = startX + mIdx * cellW;
        ctx.fillRect(x + 1, y, cellW - 2, cellH);

        if (val > 0 && cellW >= 46) {
          ctx.textAlign = 'center';
          ctx.fillStyle = ratio > 0.45 ? '#ffffff' : '#262626';
          ctx.font = '400 10px "IBM Plex Mono", ui-monospace, monospace';
          ctx.fillText(formatNumberBR(val, 0), x + cellW / 2, y + cellH / 2 + 3.5);
        }
      });
    });
    ctx.textAlign = 'left';
  }

  // Footer
  const footY = height - 18;
  ctx.strokeStyle = '#ececec';
  ctx.beginPath();
  ctx.moveTo(padX, footY - 18);
  ctx.lineTo(width - padX, footY - 18);
  ctx.stroke();

  ctx.fillStyle = '#525252';
  ctx.font = '500 11px "Public Sans", system-ui, sans-serif';
  ctx.fillText(
    'Fonte: SIM/DATASUS (Base dos Dados) via Observatório Ponto Cego',
    padX,
    footY,
  );
  ctx.textAlign = 'right';
  ctx.fillStyle = '#737373';
  ctx.fillText(
    `Gerado em ${new Date().toLocaleDateString('pt-BR')}`,
    width - padX,
    footY,
  );
  ctx.textAlign = 'left';

  const safeName = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  triggerDownload(canvas.toDataURL('image/png'), `ponto-cego-sazonalidade-${safeName || 'brasil'}.png`);
  return true;
}

function escapeCsvCell(val: string | number | null | undefined): string {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (/[;"\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

/**
 * Exports currently visible rows as an Excel-compatible UTF-8 BOM semicolon-delimited CSV.
 */
export function exportFilteredCsv(params: {
  items: AggregatedPeriodMetric[];
  growthItems: GrowthRankingItem[];
  level: 'BR' | 'UF' | 'MUN';
  ufCode?: string | null;
  scopeTitle: string;
  periodLabel: string;
  filtersSummary: string;
}): void {
  const { items, growthItems, level, ufCode, scopeTitle, periodLabel, filtersSummary } = params;
  const growthByCode = new Map(growthItems.map((g) => [g.code, g]));

  const headers = [
    'codigo_ibge',
    'nome',
    'uf',
    'periodo',
    'media_anual_registros',
    'soma_registros',
    'populacao',
    'taxa_100k',
    'variacao_5a_pct',
    'ponto_cego_pct',
    'obitos_com_lacuna',
    'lacuna_pct',
    'escala_romero_cunha',
    'raca_cor_nulo_pct',
    'estado_civil_ignorado_pct',
    'local_ocorrencia_ignorado_pct',
    'escolaridade_nulo_pct',
    'intencao_indeterminada_y10_y34',
    'razao_subnotificacao_pct',
    'filtros_ativos',
  ];

  const rows = [...items]
    .sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1))
    .map((item) => {
      const ufSigla =
        level === 'BR'
          ? UF_BY_CODE[item.code]?.sigla || item.code
          : (ufCode && UF_BY_CODE[ufCode]?.sigla) || item.code.slice(0, 2);
      const g = growthByCode.get(item.code);
      const fmtNum = (n: number | null | undefined, d: number) =>
        n === null || n === undefined || Number.isNaN(n)
          ? ''
          : n.toFixed(d).replace('.', ',');
      const primaryPct =
        item.pontoCego.hasExactLacuna && item.pontoCego.lacunaPct !== null
          ? item.pontoCego.lacunaPct
          : item.pontoCego.compositePct;
      return [
        item.code,
        item.name,
        ufSigla,
        periodLabel,
        fmtNum(item.totalCount, item.yearsWithData > 1 ? 2 : 0),
        fmtNum(item.sumCount, 0),
        fmtNum(item.population, 0),
        fmtNum(item.rate, 2),
        g ? fmtNum(g.deltaPct, 1) : '',
        fmtNum(primaryPct, 1),
        item.pontoCego.hasExactLacuna ? fmtNum(item.pontoCego.obitosComLacuna, 0) : '',
        fmtNum(item.pontoCego.lacunaPct, 1),
        getPontoCegoTier(primaryPct).label,
        fmtNum(item.pontoCego.racialPct, 1),
        fmtNum(item.pontoCego.estcivPct, 1),
        fmtNum(item.pontoCego.lococorPct, 1),
        fmtNum(item.pontoCego.escPct, 1),
        item.pontoCego.hasIntencaoIndet ? fmtNum(item.pontoCego.intencaoIndeterminada, 0) : '',
        fmtNum(item.pontoCego.subnotificacaoPct, 1),
        filtersSummary,
      ]
        .map(escapeCsvCell)
        .join(';');
    });

  const csv = [headers.join(';'), ...rows].join('\r\n');
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const safeName = scopeTitle
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  triggerDownload(url, `ponto-cego-dados-${safeName || 'brasil'}.csv`);
  URL.revokeObjectURL(url);
}

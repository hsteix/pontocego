export interface AnalysisSnapshot {
  territoryName: string;
  territoryLevel: 'Brasil' | 'UF' | 'Município';
  periodLabel: string;
  metricLabel: string;
  activeFilters: string[];
  totalDeaths: number | null;
  ratePer100k: number | null;
  population: number | null;
  referenceRateLabel?: string;
  trendLabel?: string;
  blindSpotPct?: number | null;
  undeterminedDeaths?: number | null;
  topHighlights?: string[];
}

export function buildFallbackPrompt(s: AnalysisSnapshot): string {
  const lines = [
    `Território: ${s.territoryName} (${s.territoryLevel})`,
    `Período/Janela: ${s.periodLabel}`,
    `Métrica ativa: ${s.metricLabel}`,
    `Filtros demográficos: ${s.activeFilters.length > 0 ? s.activeFilters.join(', ') : 'Nenhum (total geral)'}`,
    `Óbitos (CID-10 X60–X84): ${s.totalDeaths ?? 'N/D'}`,
    `Taxa por 100 mil hab.: ${s.ratePer100k !== null ? s.ratePer100k.toFixed(2) : 'N/D'}`,
    `População de referência: ${s.population !== null ? s.population.toLocaleString('pt-BR') : 'N/D'}`,
  ];

  if (s.referenceRateLabel) lines.push(`Referência comparativa: ${s.referenceRateLabel}`);
  if (s.trendLabel) lines.push(`Tendência recente: ${s.trendLabel}`);
  if (s.blindSpotPct !== undefined && s.blindSpotPct !== null) {
    lines.push(`Índice de Ponto Cego (lacunas de preenchimento): ${s.blindSpotPct.toFixed(1)}%`);
  }
  if (s.undeterminedDeaths !== undefined && s.undeterminedDeaths !== null) {
    lines.push(`Óbitos por Intenção Indeterminada (CID-10 Y10–Y34): ${s.undeterminedDeaths}`);
  }
  if (s.topHighlights && s.topHighlights.length > 0) {
    lines.push(`Destaques do perfil preenchido: ${s.topHighlights.join(' | ')}`);
  }

  return `Atue como um analista de epidemiologia social e ciência política. Analise este recorte do Observatório Ponto Cego (dados públicos do SIM/DATASUS via Base dos Dados + IBGE):

${lines.join('\n')}

Por favor:
1. Explique o cenário e o que esse padrão significa do ponto de vista epidemiológico e de políticas públicas.
2. Avalie a confiabilidade dos registros considerando o Índice de Ponto Cego e os óbitos por intenção indeterminada (Y10–Y34), sem inferir causalidade direta.
3. Caso a população seja pequena (< 20 mil hab.), pondere o efeito de denominador pequeno.
4. Sugira 2 a 3 perguntas ou cruzamentos relevantes para aprofundar a investigação.`;
}
export type ChangeTag = 'novo' | 'melhoria' | 'dados' | 'correcao';

export interface ChangelogEntry {
  version: string;
  date: string;
  title: string;
  items: Array<{
    tag: ChangeTag;
    text: string;
  }>;
}

export const APP_VERSION = 'v1.2';

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: 'v1.2',
    date: '26/12/2026',
    title: 'Sazonalidade reformulada e abas em largura total',
    items: [
      {
        tag: 'novo',
        text: 'Modo Desvio % nas Barras mensais para comparar cada mês com o padrão histórico de 1996–2025.',
      },
      {
        tag: 'novo',
        text: '10 momentos históricos selecionáveis na Sazonalidade com faixa destacada no gráfico (crises econômicas, COVID-19, Mariana, Brumadinho, Enchentes RS).',
      },
      {
        tag: 'melhoria',
        text: 'Abas Perfil, Sazonalidade, Comparador e Metodologia agora abrem em largura total, mantendo as barras laterais apenas no Mapa e no Top 10.',
      },
      {
        tag: 'melhoria',
        text: 'Visual do Padrão diário unificado no mesmo card e cabeçalho das demais visões de Sazonalidade.',
      },
    ],
  },
  {
    version: 'v1.1',
    date: '23/12/2026',
    title: 'Índice de Ponto Cego (Romero & Cunha) e base 1996–2025',
    items: [
      {
        tag: 'dados',
        text: 'Inclusão de Escolaridade, Faixa Etária, Óbitos com Lacuna e Intenção Indeterminada (CID-10 Y10–Y34) na série 1996–2025.',
      },
      {
        tag: 'novo',
        text: 'Aba Perfil Demográfico com alternância entre total geral e apenas registros preenchidos.',
      },
      {
        tag: 'novo',
        text: 'Aba Padrão diário com distribuição por dia da semana e ranking de datas recorrentes.',
      },
    ],
  },
  {
    version: 'v1.0',
    date: '12/2026',
    title: 'Lançamento do Observatório Ponto Cego',
    items: [
      {
        tag: 'novo',
        text: 'Mapa coroplético interativo do Brasil com drill-down para estados e 5.570 municípios usando malhas oficiais do IBGE.',
      },
      {
        tag: 'novo',
        text: 'Comparador de até 3 localidades, exportação em PNG/CSV, link compartilhável e gerador de citação (ABNT e BibTeX).',
      },
    ],
  },
];
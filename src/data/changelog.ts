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

export const APP_VERSION = 'v1.4.2';

export const CHANGELOG_ENTRIES: ChangelogEntry[] = [
  {
    version: 'v1.4.2',
    date: '29/12/2026',
    title: 'Análise com IA estabilizada, links com aba ativa e topo compacto',
    items: [
      {
        tag: 'melhoria',
        text: 'Barra superior do mapa compactada de 3 para 2 linhas (combinando slider de ano e busca rápida), liberando mais área útil para visualização em telas menores.',
      },
      {
        tag: 'melhoria',
        text: 'Links compartilháveis agora preservam a aba ativa (?aba=determinantes, sazonalidade, perfil, comparador, etc.) ao abrir o endereço.',
      },
      {
        tag: 'melhoria',
        text: 'Seção de Metodologia atualizada com as fontes da aba Determinantes (PIB/IBGE, Gini/PNAD, Álcool SIM/Vigitel/PNS/OMS e Censo) e nota sobre falácia ecológica; aviso explícito de denominador total em Determinantes quando há filtro demográfico.',
      },
      {
        tag: 'melhoria',
        text: 'Acordeões desabilitados de Bases complementares no painel de filtros substituídos por nota editorial direta sobre os pontos cegos da Declaração de Óbito, com atalho para a Metodologia.',
      },
      {
        tag: 'correcao',
        text: 'Estabilização da rota serverless /api/analyze com maior limite de tokens e fallback automático de modelo em caso de sobrecarga.',
      },
    ],
  },
  {
    version: 'v1.4.1',
    date: '29/12/2026',
    title: 'Refinamentos de leitura, consistência estatística e limpeza visual',
    items: [
      {
        tag: 'melhoria',
        text: 'Aba Determinantes agora exibe as siglas das UFs no gráfico de dispersão (com opção de ativar/ocultar) e traz interpretação automática da força da correlação (Pearson r).',
      },
      {
        tag: 'melhoria',
        text: 'Painel lateral simplificado: o detalhamento por campo do Índice de Ponto Cego agora abre sob demanda ("Detalhar"), liberando mais espaço para a Série Histórica.',
      },
      {
        tag: 'melhoria',
        text: 'Sinalização explícita de filtros demográficos ativos nas abas Comparador e Determinantes (com botão para limpar) e aviso de denominador populacional total ao filtrar subgrupos no modo Taxa.',
      },
      {
        tag: 'correcao',
        text: 'Alinhamento do cálculo do Índice de Ponto Cego do Brasil no Comparador, atualização automática do modal de Análise ao trocar filtros e remoção de botão legado no painel lateral.',
      },
    ],
  },
  {
    version: 'v1.4',
    date: '29/12/2026',
    title: 'Aba de Determinantes Socioeconômicos (correlação ecológica e série paralela)',
    items: [
      {
        tag: 'novo',
        text: 'Nova aba Determinantes com gráfico de dispersão por UF (Pearson r, R² e reta de tendência) cruzando taxas de suicídio com PIB per capita (IBGE), Índice de Gini (PNAD Contínua), álcool (SIM, Vigitel e PNS) e população sem religião (Censo IBGE).',
      },
      {
        tag: 'novo',
        text: 'Gráfico de evolução paralela (longitudinal) comparando a taxa de suicídio com o consumo de álcool per capita da OMS (Brasil) ou com o indicador selecionado por UF.',
      },
    ],
  },
  {
    version: 'v1.3',
    date: '26/12/2026',
    title: 'Análise profunda do recorte com IA e trajetória de pesquisa',
    items: [
      {
        tag: 'novo',
        text: 'Botão "Analisar recorte" no rodapé do mapa para gerar leitura técnica e epidemiológica dos parâmetros selecionados (com fallback automático para copiar prompt estruturado).',
      },
      {
        tag: 'melhoria',
        text: 'Modal Sobre o Observatório atualizado com a trajetória acadêmica e a dissertação de mestrado em Global Politics (Malmö University).',
      },
    ],
  },
  {
    version: 'v1.2',
    date: '26/12/2026',
    title: 'Sazonalidade reformulada, abas em largura total e Notas de Atualização',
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
        tag: 'novo',
        text: 'Modais de Notas de Atualização e Sobre o Observatório no cabeçalho.',
      },
      {
        tag: 'melhoria',
        text: 'Abas Perfil, Sazonalidade, Comparador e Metodologia agora abrem em largura total, mantendo as barras laterais apenas no Mapa e no Top 10.',
      },
      {
        tag: 'melhoria',
        text: 'Visual do Padrão diário unificado no mesmo card das demais visões de Sazonalidade e limpeza de código e dependências legadas.',
      },
    ],
  },
  {
    version: 'v1.1',
    date: '23/12/2026',
    title: 'Índice de Ponto Cego (Romero & Cunha) e série completa 1996–2025',
    items: [
      {
        tag: 'dados',
        text: 'Inclusão dos dados de 2025, Escolaridade, Faixa Etária, Óbitos com Lacuna e Intenção Indeterminada (CID-10 Y10–Y34) na série 1996–2025.',
      },
      {
        tag: 'novo',
        text: 'Cálculo do Índice de Ponto Cego para auditar a completude dos registros por localidade e período.',
      },
      {
        tag: 'novo',
        text: 'Aba Perfil Demográfico com alternância entre total geral e registros preenchidos, além da visão de Padrão diário.',
      },
      {
        tag: 'melhoria',
        text: 'Navegação reorganizada em abas superiores, menu lateral em acordeão e carregamento estático otimizado por UF.',
      },
    ],
  },
  {
    version: 'v1.0',
    date: '12/2026',
    title: 'Reconstrução nacional: nasce o Observatório Ponto Cego',
    items: [
      {
        tag: 'novo',
        text: 'Expansão do projeto para todo o Brasil: mapa coroplético interativo com drill-down para 27 UFs e 5.570 municípios usando malhas oficiais do IBGE.',
      },
      {
        tag: 'dados',
        text: 'Integração da série histórica do SIM/DATASUS (CID-10 X60–X84, via Base dos Dados/BigQuery) com a espinha populacional do IBGE.',
      },
      {
        tag: 'novo',
        text: 'Comparador de até 3 localidades, exportação em PNG/CSV, link compartilhável e gerador de citação (ABNT e BibTeX).',
      },
    ],
  },
  {
    version: 'v0.1',
    date: '2024',
    title: 'Primeira versão: mapa interativo municipal do Rio de Janeiro',
    items: [
      {
        tag: 'novo',
        text: 'Lançamento inicial do projeto como mapa interativo estático voltado à visualização de dados municipais do estado do Rio de Janeiro.',
      },
      {
        tag: 'dados',
        text: 'Primeiros cruzamentos experimentais de bases públicas municipais e malhas cartográficas do IBGE.',
      },
    ],
  },
];
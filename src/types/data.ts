export type MetricMode = 'rate' | 'absolute';
export type PeriodWindow = 1 | 3 | 5;
export type ScaleMode = 'linear' | 'quantile';
export type PopSizeBracket = 'Todas' | 'ate20k' | '20k_100k' | '100k_500k' | 'acima500k';

export interface UfInfo {
  code: string; // 2-digit IBGE code
  sigla: string;
  name: string;
  region: string;
}

export const UF_LIST: UfInfo[] = [
  { code: '12', sigla: 'AC', name: 'Acre', region: 'Norte' },
  { code: '27', sigla: 'AL', name: 'Alagoas', region: 'Nordeste' },
  { code: '16', sigla: 'AP', name: 'Amapá', region: 'Norte' },
  { code: '13', sigla: 'AM', name: 'Amazonas', region: 'Norte' },
  { code: '29', sigla: 'BA', name: 'Bahia', region: 'Nordeste' },
  { code: '23', sigla: 'CE', name: 'Ceará', region: 'Nordeste' },
  { code: '53', sigla: 'DF', name: 'Distrito Federal', region: 'Centro-Oeste' },
  { code: '32', sigla: 'ES', name: 'Espírito Santo', region: 'Sudeste' },
  { code: '52', sigla: 'GO', name: 'Goiás', region: 'Centro-Oeste' },
  { code: '21', sigla: 'MA', name: 'Maranhão', region: 'Nordeste' },
  { code: '51', sigla: 'MT', name: 'Mato Grosso', region: 'Centro-Oeste' },
  { code: '50', sigla: 'MS', name: 'Mato Grosso do Sul', region: 'Centro-Oeste' },
  { code: '31', sigla: 'MG', name: 'Minas Gerais', region: 'Sudeste' },
  { code: '15', sigla: 'PA', name: 'Pará', region: 'Norte' },
  { code: '25', sigla: 'PB', name: 'Paraíba', region: 'Nordeste' },
  { code: '41', sigla: 'PR', name: 'Paraná', region: 'Sul' },
  { code: '26', sigla: 'PE', name: 'Pernambuco', region: 'Nordeste' },
  { code: '22', sigla: 'PI', name: 'Piauí', region: 'Nordeste' },
  { code: '33', sigla: 'RJ', name: 'Rio de Janeiro', region: 'Sudeste' },
  { code: '24', sigla: 'RN', name: 'Rio Grande do Norte', region: 'Nordeste' },
  { code: '43', sigla: 'RS', name: 'Rio Grande do Sul', region: 'Sul' },
  { code: '11', sigla: 'RO', name: 'Rondônia', region: 'Norte' },
  { code: '14', sigla: 'RR', name: 'Roraima', region: 'Norte' },
  { code: '42', sigla: 'SC', name: 'Santa Catarina', region: 'Sul' },
  { code: '35', sigla: 'SP', name: 'São Paulo', region: 'Sudeste' },
  { code: '28', sigla: 'SE', name: 'Sergipe', region: 'Nordeste' },
  { code: '17', sigla: 'TO', name: 'Tocantins', region: 'Norte' },
];

export const UF_BY_CODE: Record<string, UfInfo> = Object.fromEntries(
  UF_LIST.map((u) => [u.code, u]),
);

export const UF_BY_SIGLA: Record<string, UfInfo> = Object.fromEntries(
  UF_LIST.map((u) => [u.sigla.toUpperCase(), u]),
);

export interface FilterOption {
  value: string;
  label: string;
}

export const GENERO_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Feminino', label: 'Feminino' },
  { value: 'Masculino', label: 'Masculino' },
];

export const FAIXA_ETARIA_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: '01-04', label: '01-04' },
  { value: '05-09', label: '05-09' },
  { value: '10-14', label: '10-14' },
  { value: '15-19', label: '15-19' },
  { value: '20-29', label: '20-29' },
  { value: '30-39', label: '30-39' },
  { value: '40-49', label: '40-49' },
  { value: '50-59', label: '50-59' },
  { value: '60-69', label: '60-69' },
  { value: '70-79', label: '70-79' },
  { value: '80+', label: '80+' },
];

export const RACIAL_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Branca', label: 'Branca' },
  { value: 'Preta', label: 'Preta' },
  { value: 'Parda', label: 'Parda' },
  { value: 'Amarela', label: 'Amarela' },
  { value: 'Indígena', label: 'Indígena' },
  { value: 'Ignorado', label: 'Nulo' },
];

export const ESTCIV_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Solteiro', label: 'Solteiro' },
  { value: 'Casado', label: 'Casado' },
  { value: 'Viúvo', label: 'Viúvo' },
  { value: 'Separado', label: 'Separado' },
  { value: 'União Estável', label: 'União Est.' },
  { value: 'Ignorado', label: 'Ignorado' },
];

export const ESC2010_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Sem Escolaridade', label: 'Nenhuma' },
  { value: 'Fundamental I', label: '1 a 3 anos' },
  { value: 'Fundamental II', label: '4 a 7 anos' },
  { value: 'Médio', label: '8 a 11 anos' },
  { value: 'Superior', label: '12+ anos' },
  { value: 'Ignorado', label: 'Nulo / Ign.' },
];

export const LOCOCOR_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Domicílio', label: 'Domicílio' },
  { value: 'Hospital', label: 'Hospital' },
  { value: 'Estab. Saúde', label: 'Estab. Saúde' },
  { value: 'Via Pública', label: 'Via Pública' },
  { value: 'Outros', label: 'Outros' },
  { value: 'Ignorado', label: 'Ignorado' },
];

// Optional complementary dimensions suggested for future linked datasets (outside standard DATASUS/SIM)
export const RENDA_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Até 1 SM', label: 'Até 1 SM' },
  { value: '1 a 3 SM', label: '1 a 3 SM' },
  { value: '3 a 5 SM', label: '3 a 5 SM' },
  { value: '5+ SM', label: '5+ SM' },
  { value: 'Ignorado', label: 'Ignorado' },
];

export const MORADIA_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Própria', label: 'Própria' },
  { value: 'Alugada', label: 'Alugada' },
  { value: 'Situação de Rua', label: 'Situação de rua' },
  { value: 'Instituição', label: 'Instituição' },
  { value: 'Ignorado', label: 'Ignorado' },
];

export const IDENTIDADE_GENERO_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Cis', label: 'Cisgênero' },
  { value: 'Trans', label: 'Transgênero' },
  { value: 'Não-binário', label: 'Não-binário' },
  { value: 'Ignorado', label: 'Ignorado' },
];

export const ANTECEDENTES_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todas' },
  { value: 'Sem registro', label: 'Sem registro' },
  { value: 'Com registro', label: 'Com registro' },
  { value: 'Ignorado', label: 'Ignorado' },
];

export const MONTH_LABELS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export const POP_SIZE_OPTIONS: FilterOption[] = [
  { value: 'Todas', label: 'Todos os portes' },
  { value: 'ate20k', label: 'Até 20 mil' },
  { value: '20k_100k', label: '20–100 mil' },
  { value: '100k_500k', label: '100–500 mil' },
  { value: 'acima500k', label: 'Acima de 500 mil' },
];

export const DEFAULT_YEARS = Array.from({ length: 30 }, (_, i) => 1996 + i);

export type BreakdownDimensionKey =
  | 'genero'
  | 'faixaEtaria'
  | 'racial'
  | 'estciv'
  | 'esc2010'
  | 'lococor'
  | 'renda'
  | 'moradia'
  | 'identidadeGenero'
  | 'antecedentes';

export interface FilterState {
  genero: string[];
  faixaEtaria: string[];
  racial: string[];
  estciv: string[];
  esc2010: string[];
  lococor: string[];
  renda: string[];
  moradia: string[];
  identidadeGenero: string[];
  antecedentes: string[];
}

export const INITIAL_FILTERS: FilterState = {
  genero: [],
  faixaEtaria: [],
  racial: [],
  estciv: [],
  esc2010: [],
  lococor: [],
  renda: [],
  moradia: [],
  identidadeGenero: [],
  antecedentes: [],
};

export interface LocalityRecord {
  name: string;
  total: number;
  population?: number;
  genero?: Record<string, number>;
  faixaEtaria?: Record<string, number>;
  racial?: Record<string, number>;
  estciv?: Record<string, number>;
  esc2010?: Record<string, number>;
  lococor?: Record<string, number>;
  meses?: Record<string, number>; // "01".."12"
  // Data quality / underreporting indicators (optional CSV columns)
  obitosComLacuna?: number;
  lacunaDenom?: number;
  intencaoIndeterminada?: number;
  intencaoDenom?: number;
  // Complementary optional datasets (not in standard SIM/DATASUS)
  renda?: Record<string, number>;
  moradia?: Record<string, number>;
  identidadeGenero?: Record<string, number>;
  antecedentes?: Record<string, number>;
}

export interface AvailableUfSummary {
  sigla: string;
  name: string;
  years: number[];
  municipalCount: number;
  updatedAt: string;
}

export interface AvailableDimensions {
  genero?: boolean;
  faixaEtaria?: boolean;
  racial?: boolean;
  estciv?: boolean;
  esc2010?: boolean;
  lococor?: boolean;
  meses?: boolean;
  renda?: boolean;
  moradia?: boolean;
  identidadeGenero?: boolean;
  antecedentes?: boolean;
}

export interface Manifest {
  years: number[];
  defaultYear: number;
  availableUfs: Record<string, AvailableUfSummary>;
  availableDimensions: AvailableDimensions;
  preliminaryYears?: number[];
  populationSourceNote?: string;
  totalRecordsCount?: number;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface BrasilYearDoc {
  year: number;
  states: Record<string, LocalityRecord>;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface UfChunkDoc {
  uf: string;
  year: number;
  chunkIndex: number;
  municipalities: Record<string, LocalityRecord>;
  updatedAt?: unknown;
  updatedBy?: string;
}

export interface UploadLogEntry {
  id: string;
  fileName: string;
  scope: 'brasil' | 'municipios' | 'manual' | 'delete';
  uf?: string;
  years: number[];
  rowsProcessed: number;
  uploadedBy: string;
  uploadedByEmail?: string;
  uploadedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface AdminUserEntry {
  uid: string;
  email: string;
  displayName?: string;
  grantedBy: string;
  grantedAt?: { seconds: number; nanoseconds: number } | null;
}

export interface ComparatorItem {
  id: string; // e.g. "uf:33" or "mun:33:330455"
  level: 'BR' | 'UF' | 'MUN';
  code: string;
  ufCode?: string;
  name: string;
  subtitle: string;
}

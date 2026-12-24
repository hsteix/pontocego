import { useState } from 'react';
import { ChevronDown, RotateCcw, X } from 'lucide-react';
import {
  ANTECEDENTES_OPTIONS,
  AvailableDimensions,
  BreakdownDimensionKey,
  ESC2010_OPTIONS,
  ESTCIV_OPTIONS,
  FAIXA_ETARIA_OPTIONS,
  FilterOption,
  FilterState,
  GENERO_OPTIONS,
  IDENTIDADE_GENERO_OPTIONS,
  LOCOCOR_OPTIONS,
  MORADIA_OPTIONS,
  POP_SIZE_OPTIONS,
  PopSizeBracket,
  RACIAL_OPTIONS,
  RENDA_OPTIONS,
} from '../types/data';

export interface DimensionAvailability {
  hasDimension: Partial<Record<BreakdownDimensionKey, boolean>>;
  optionCounts: Partial<Record<BreakdownDimensionKey, Record<string, number>>>;
  popSizeCounts: Record<Exclude<PopSizeBracket, 'Todas'>, number>;
}

interface FilterPanelProps {
  filters: FilterState;
  popSize: Exclude<PopSizeBracket, 'Todas'>[];
  level: 'BR' | 'UF' | 'MUN';
  availableDimensions: AvailableDimensions;
  dimensionAvailability: DimensionAvailability;
  selectedYear: number;
  hasAnyData: boolean;
  onChange: <K extends keyof FilterState>(key: K, value: FilterState[K]) => void;
  onPopSizeChange: (brackets: Exclude<PopSizeBracket, 'Todas'>[]) => void;
  onReset: () => void;
  isDrawer?: boolean;
  onCloseDrawer?: () => void;
}

type AccordionKey =
  | 'genero'
  | 'faixaEtaria'
  | 'racial'
  | 'popSize'
  | 'estciv'
  | 'esc2010'
  | 'lococor'
  | 'renda'
  | 'moradia'
  | 'identidadeGenero'
  | 'antecedentes';

function toggleMultiValue(current: string[], value: string): string[] {
  if (value === 'Todas') return [];
  if (current.includes(value)) {
    return current.filter((v) => v !== value);
  }
  return [...current, value];
}

interface AccordionItemProps {
  title: string;
  isOpen: boolean;
  activeCount: number;
  disabled?: boolean;
  onToggle: () => void;
  note?: string;
  options: FilterOption[];
  selected: string[];
  columns: 1 | 2 | 3;
  fullWidthFirst?: boolean;
  onChange: (nextSelected: string[]) => void;
  optionCounts?: Record<string, number>;
  checkOptionAvailability?: boolean;
}

function FilterAccordionItem({
  title,
  isOpen,
  activeCount,
  disabled = false,
  onToggle,
  note,
  options,
  selected,
  columns,
  fullWidthFirst = false,
  onChange,
  optionCounts,
  checkOptionAvailability = false,
}: AccordionItemProps) {
  const gridCols =
    columns === 3 ? 'grid-cols-3' : columns === 2 ? 'grid-cols-2' : 'grid-cols-1';
  const multiNote =
    !disabled && selected.length >= 2 ? `${selected.length} opções somadas` : undefined;
  const effectiveNote = note || multiNote;

  return (
    <div className="border-b border-[#e5e5e5] last:border-b-0">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#6b1024] ${
          isOpen ? 'bg-[#f4eeef]' : 'hover:bg-[#f2f2f2]'
        }`}
      >
        <span
          className={`font-display text-[12.5px] font-semibold truncate ${
            disabled && activeCount === 0
              ? 'text-neutral-400'
              : isOpen
                ? 'text-[#4a0616]'
                : 'text-neutral-800'
          }`}
        >
          {title}
        </span>

        <span className="flex items-center gap-1.5 shrink-0">
          {activeCount > 0 && (
            <span
              className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-[3px] bg-[#6b1024] text-white font-mono-num text-[10px] font-semibold leading-none"
              aria-label={`${activeCount} ${activeCount === 1 ? 'filtro ativo' : 'filtros ativos'}`}
            >
              {activeCount}
            </span>
          )}
          <ChevronDown
            className={`w-3.5 h-3.5 transition-transform duration-150 ${
              isOpen ? 'rotate-180 text-[#6b1024]' : 'text-neutral-400'
            }`}
          />
        </span>
      </button>

      {isOpen && (
        <div className="px-3 pb-3 pt-1.5 bg-white">
          {effectiveNote && (
            <p
              className={`text-[10.5px] mb-2 leading-snug ${
                disabled
                  ? 'text-neutral-400 italic'
                  : !note && multiNote
                    ? 'text-[#6b1024] font-medium'
                    : 'text-neutral-500'
              }`}
            >
              {effectiveNote}
            </p>
          )}
          <div className={`grid ${gridCols} gap-1.5`}>
            {options.map((opt, idx) => {
              const isAllOption = opt.value === 'Todas';
              const isActive = isAllOption ? selected.length === 0 : selected.includes(opt.value);
              const spanFull = fullWidthFirst && idx === 0;

              let isDisabled = false;
              if (!isActive) {
                if (disabled) {
                  isDisabled = true;
                } else if (checkOptionAvailability && !isAllOption && optionCounts) {
                  const cnt = optionCounts[opt.value] ?? 0;
                  if (cnt <= 0) isDisabled = true;
                }
              }

              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isDisabled}
                  aria-disabled={isDisabled}
                  aria-pressed={isActive}
                  onClick={() => onChange(toggleMultiValue(selected, opt.value))}
                  className={[
                    'min-h-[30px] lg:min-h-[28px] px-2 py-1 text-[11px] font-medium rounded-[3px] transition-all text-center leading-tight whitespace-nowrap truncate focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b1024] focus-visible:ring-offset-1',
                    spanFull ? (columns === 3 ? 'col-span-3' : 'col-span-2') : '',
                    isDisabled
                      ? 'bg-[#ececec] text-neutral-400 border border-[#e2e2e2] cursor-not-allowed'
                      : isActive
                        ? 'bg-[#6b1024] text-white border border-[#4a0616] shadow-[inset_0_2px_4px_rgba(0,0,0,0.3)] cursor-pointer'
                        : 'bg-[#6e6e6e] text-white border border-transparent hover:bg-[#525252] cursor-pointer',
                  ].join(' ')}
                  title={
                    isDisabled
                      ? 'Indisponível para este local/ano (sem registros)'
                      : checkOptionAvailability &&
                          !isAllOption &&
                          optionCounts &&
                          optionCounts[opt.value] > 0
                        ? `${opt.label} (${optionCounts[opt.value].toLocaleString('pt-BR')} reg.) — clique para ${isActive ? 'remover' : 'incluir'}`
                        : isAllOption
                          ? `${opt.label} (limpar seleção deste grupo)`
                          : `${opt.label} — clique para ${isActive ? 'remover' : 'incluir'}`
                  }
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function FilterPanel({
  filters,
  popSize,
  level,
  availableDimensions,
  dimensionAvailability,
  selectedYear,
  hasAnyData,
  onChange,
  onPopSizeChange,
  onReset,
  isDrawer = false,
  onCloseDrawer,
}: FilterPanelProps) {
  // Exclusive accordion: strictly one filter category expanded at a time
  const [openKey, setOpenKey] = useState<AccordionKey | null>('genero');
  const [showComplementary, setShowComplementary] = useState(false);

  const toggleGroup = (key: AccordionKey) => {
    setOpenKey((prev) => (prev === key ? null : key));
  };

  const totalActiveCount =
    Object.values(filters).reduce((acc, arr) => acc + arr.length, 0) +
    (level === 'UF' ? popSize.length : 0);
  const hasActiveFilter = totalActiveCount > 0;
  const racialBefore2000 = hasAnyData && selectedYear < 2000;

  const isDimAvailable = (key: BreakdownDimensionKey): boolean => {
    if (!hasAnyData) return false;
    return Boolean(dimensionAvailability.hasDimension[key]);
  };

  const COMPLEMENTARY_KEYS = new Set<BreakdownDimensionKey>([
    'renda',
    'moradia',
    'identidadeGenero',
    'antecedentes',
  ]);

  const getDimNote = (key: BreakdownDimensionKey, fallback?: string): string | undefined => {
    if (!hasAnyData) return 'Sem dados carregados';
    if (!availableDimensions[key] && !isDimAvailable(key)) {
      return COMPLEMENTARY_KEYS.has(key)
        ? 'Ponto cego oficial — não coletado no SIM/DATASUS'
        : 'Ausente nos arquivos CSV atuais';
    }
    if (!isDimAvailable(key)) return 'Sem dados para este local/ano';
    return fallback;
  };

  const popAvailableInView = level === 'UF';
  const popOptionCounts: Record<string, number> = {
    ate20k: dimensionAvailability.popSizeCounts.ate20k,
    '20k_100k': dimensionAvailability.popSizeCounts['20k_100k'],
    '100k_500k': dimensionAvailability.popSizeCounts['100k_500k'],
    acima500k: dimensionAvailability.popSizeCounts.acima500k,
  };

  const complementaryActiveCount =
    filters.renda.length +
    filters.moradia.length +
    filters.identidadeGenero.length +
    filters.antecedentes.length;

  const hasAnyComplementary = Boolean(
    isDimAvailable('renda') ||
      isDimAvailable('moradia') ||
      isDimAvailable('identidadeGenero') ||
      isDimAvailable('antecedentes') ||
      availableDimensions.renda ||
      availableDimensions.moradia ||
      availableDimensions.identidadeGenero ||
      availableDimensions.antecedentes,
  );

  // If user leaves UF view while porte accordion is open, switch cleanly to Gênero
  const effectiveOpenKey: AccordionKey | null =
    openKey === 'popSize' && level !== 'UF' ? 'genero' : openKey;

  return (
    <div
      className={
        isDrawer
          ? 'h-full flex flex-col bg-white'
          : 'h-full flex flex-col bg-[#fafafa] border border-[#e5e5e5] rounded-md overflow-hidden'
      }
    >
      {/* Header strip */}
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-[#e5e5e5] bg-[#fafafa] shrink-0">
        <div className="min-w-0">
          <h2 className="font-display text-[13px] font-semibold text-neutral-900 leading-none">
            Filtros
          </h2>
          <p className="text-[10.5px] text-neutral-500 mt-1 truncate">
            {hasActiveFilter
              ? `${totalActiveCount} ${totalActiveCount === 1 ? 'seleção ativa' : 'seleções ativas'}`
              : 'Clique para combinar opções'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {hasActiveFilter && (
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-medium text-[#6b1024] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded-[3px] transition-colors cursor-pointer"
              title="Limpar todos os filtros"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Limpar</span>
            </button>
          )}
          {isDrawer && (
            <button
              type="button"
              onClick={onCloseDrawer}
              className="p-1 text-neutral-600 hover:text-neutral-900 rounded cursor-pointer"
              aria-label="Fechar filtros"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Exclusive Accordion List (no scrollbar needed on standard desktop heights) */}
      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#e5e5e5]">
        <div>
          <FilterAccordionItem
            title="Gênero"
            isOpen={effectiveOpenKey === 'genero'}
            activeCount={filters.genero.length}
            disabled={!isDimAvailable('genero')}
            onToggle={() => toggleGroup('genero')}
            options={GENERO_OPTIONS}
            selected={filters.genero}
            columns={1}
            optionCounts={dimensionAvailability.optionCounts.genero}
            checkOptionAvailability
            note={getDimNote('genero')}
            onChange={(vals) => onChange('genero', vals)}
          />

          <FilterAccordionItem
            title="Faixa Etária"
            isOpen={effectiveOpenKey === 'faixaEtaria'}
            activeCount={filters.faixaEtaria.length}
            disabled={!isDimAvailable('faixaEtaria')}
            onToggle={() => toggleGroup('faixaEtaria')}
            options={FAIXA_ETARIA_OPTIONS}
            selected={filters.faixaEtaria}
            columns={3}
            optionCounts={dimensionAvailability.optionCounts.faixaEtaria}
            checkOptionAvailability
            note={getDimNote('faixaEtaria')}
            onChange={(vals) => onChange('faixaEtaria', vals)}
          />

          <FilterAccordionItem
            title="Racial"
            isOpen={effectiveOpenKey === 'racial'}
            activeCount={filters.racial.length}
            disabled={!isDimAvailable('racial')}
            onToggle={() => toggleGroup('racial')}
            options={RACIAL_OPTIONS}
            selected={filters.racial}
            columns={2}
            fullWidthFirst
            optionCounts={dimensionAvailability.optionCounts.racial}
            checkOptionAvailability
            note={getDimNote(
              'racial',
              racialBefore2000 ? 'Disponível a partir de 2000 (antes: Nulo)' : undefined,
            )}
            onChange={(vals) => onChange('racial', vals)}
          />

          {level === 'UF' && (
            <FilterAccordionItem
              title="Porte Populacional"
              isOpen={effectiveOpenKey === 'popSize'}
              activeCount={popSize.length}
              disabled={!popAvailableInView}
              onToggle={() => toggleGroup('popSize')}
              options={POP_SIZE_OPTIONS}
              selected={popSize}
              columns={2}
              fullWidthFirst
              optionCounts={popOptionCounts}
              checkOptionAvailability={popAvailableInView}
              note="Evita distorção em cidades muito pequenas"
              onChange={(vals) => onPopSizeChange(vals as Exclude<PopSizeBracket, 'Todas'>[])}
            />
          )}

          <FilterAccordionItem
            title="Estado Civil"
            isOpen={effectiveOpenKey === 'estciv'}
            activeCount={filters.estciv.length}
            disabled={!isDimAvailable('estciv')}
            onToggle={() => toggleGroup('estciv')}
            options={ESTCIV_OPTIONS}
            selected={filters.estciv}
            columns={2}
            fullWidthFirst
            optionCounts={dimensionAvailability.optionCounts.estciv}
            checkOptionAvailability
            note={getDimNote('estciv')}
            onChange={(vals) => onChange('estciv', vals)}
          />

          <FilterAccordionItem
            title="Escolaridade"
            isOpen={effectiveOpenKey === 'esc2010'}
            activeCount={filters.esc2010.length}
            disabled={!isDimAvailable('esc2010')}
            onToggle={() => toggleGroup('esc2010')}
            options={ESC2010_OPTIONS}
            selected={filters.esc2010}
            columns={2}
            fullWidthFirst
            optionCounts={dimensionAvailability.optionCounts.esc2010}
            checkOptionAvailability
            note={getDimNote('esc2010')}
            onChange={(vals) => onChange('esc2010', vals)}
          />

          <FilterAccordionItem
            title="Local de Ocorrência"
            isOpen={effectiveOpenKey === 'lococor'}
            activeCount={filters.lococor.length}
            disabled={!isDimAvailable('lococor')}
            onToggle={() => toggleGroup('lococor')}
            options={LOCOCOR_OPTIONS}
            selected={filters.lococor}
            columns={2}
            fullWidthFirst
            optionCounts={dimensionAvailability.optionCounts.lococor}
            checkOptionAvailability
            note={getDimNote('lococor')}
            onChange={(vals) => onChange('lococor', vals)}
          />
        </div>

        {/* Complementary datasets section (only shown when user expands it) */}
        <div className="bg-[#fafafa]">
          <button
            type="button"
            onClick={() => setShowComplementary((v) => !v)}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-left text-[11.5px] font-medium transition-colors cursor-pointer ${
              hasAnyComplementary
                ? 'text-neutral-700 hover:bg-[#f2f2f2]'
                : 'text-neutral-400 hover:text-neutral-600'
            }`}
          >
            <span className="truncate">Bases complementares</span>
            <span className="flex items-center gap-1.5 shrink-0">
              {complementaryActiveCount > 0 && (
                <span className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center rounded-[3px] bg-[#6b1024] text-white font-mono-num text-[10px] font-semibold">
                  {complementaryActiveCount}
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 transition-transform duration-150 ${
                  showComplementary ? 'rotate-180 text-neutral-600' : 'text-neutral-400'
                }`}
              />
            </span>
          </button>

          {showComplementary && (
            <div className="border-t border-[#e5e5e5]">
              <p className="text-[10.5px] text-neutral-500 leading-snug px-3 py-2 bg-[#f5f5f5]">
                Recortes fora do SIM/DATASUS padrão; disponíveis após importar base complementar.
              </p>
              <FilterAccordionItem
                title="Faixa de Renda"
                isOpen={effectiveOpenKey === 'renda'}
                activeCount={filters.renda.length}
                disabled={!isDimAvailable('renda')}
                onToggle={() => toggleGroup('renda')}
                options={RENDA_OPTIONS}
                selected={filters.renda}
                columns={2}
                fullWidthFirst
                optionCounts={dimensionAvailability.optionCounts.renda}
                checkOptionAvailability
                note={getDimNote('renda')}
                onChange={(vals) => onChange('renda', vals)}
              />
              <FilterAccordionItem
                title="Situação de Moradia"
                isOpen={effectiveOpenKey === 'moradia'}
                activeCount={filters.moradia.length}
                disabled={!isDimAvailable('moradia')}
                onToggle={() => toggleGroup('moradia')}
                options={MORADIA_OPTIONS}
                selected={filters.moradia}
                columns={2}
                fullWidthFirst
                optionCounts={dimensionAvailability.optionCounts.moradia}
                checkOptionAvailability
                note={getDimNote('moradia')}
                onChange={(vals) => onChange('moradia', vals)}
              />
              <FilterAccordionItem
                title="Identidade de Gênero"
                isOpen={effectiveOpenKey === 'identidadeGenero'}
                activeCount={filters.identidadeGenero.length}
                disabled={!isDimAvailable('identidadeGenero')}
                onToggle={() => toggleGroup('identidadeGenero')}
                options={IDENTIDADE_GENERO_OPTIONS}
                selected={filters.identidadeGenero}
                columns={2}
                fullWidthFirst
                optionCounts={dimensionAvailability.optionCounts.identidadeGenero}
                checkOptionAvailability
                note={getDimNote('identidadeGenero')}
                onChange={(vals) => onChange('identidadeGenero', vals)}
              />
              <FilterAccordionItem
                title="Antecedentes Criminais"
                isOpen={effectiveOpenKey === 'antecedentes'}
                activeCount={filters.antecedentes.length}
                disabled={!isDimAvailable('antecedentes')}
                onToggle={() => toggleGroup('antecedentes')}
                options={ANTECEDENTES_OPTIONS}
                selected={filters.antecedentes}
                columns={2}
                fullWidthFirst
                optionCounts={dimensionAvailability.optionCounts.antecedentes}
                checkOptionAvailability
                note={getDimNote('antecedentes')}
                onChange={(vals) => onChange('antecedentes', vals)}
              />
            </div>
          )}
        </div>
      </div>

      {isDrawer && (
        <div className="p-3 border-t border-[#e5e5e5] bg-[#fafafa] shrink-0">
          <button
            type="button"
            onClick={onCloseDrawer}
            className="w-full py-2.5 text-sm font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded transition-colors cursor-pointer"
          >
            Aplicar filtros
          </button>
        </div>
      )}
    </div>
  );
}

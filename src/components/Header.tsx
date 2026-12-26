import { History, Info, SlidersHorizontal } from 'lucide-react';
import { APP_VERSION } from '../data/changelog';

interface HeaderProps {
  onBrandClick: () => void;
  onOpenAdmin?: () => void;
  onOpenMobileFilters?: () => void;
  onOpenChangelog?: () => void;
  onOpenAbout?: () => void;
  activeFilterCount: number;
  isAdminSignedIn?: boolean;
}

export function Header({
  onBrandClick,
  onOpenMobileFilters,
  onOpenChangelog,
  onOpenAbout,
  activeFilterCount,
}: HeaderProps) {
  return (
    <header className="shrink-0 z-30 h-12 bg-white border-b border-[#e5e5e5]">
      <div className="max-w-[1600px] mx-auto h-full px-4 lg:px-5 flex items-center justify-between gap-4">
        {/* Zone 1: Single-line Brand mark & wordmark */}
        <button
          type="button"
          onClick={onBrandClick}
          className="inline-flex items-center gap-2 font-display text-base sm:text-lg font-bold tracking-tight text-neutral-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6b1024] rounded"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 28 28"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="shrink-0"
            aria-hidden="true"
          >
            <rect width="28" height="28" rx="6" fill="#6b1024" />
            <circle cx="14" cy="14" r="8" stroke="#FFFFFF" strokeWidth="1.75" />
            <path
              d="M14 9.25A4.75 4.75 0 1 0 18.75 14"
              stroke="#FFFFFF"
              strokeWidth="1.75"
              strokeLinecap="round"
            />
            <circle cx="14" cy="14" r="2.2" fill="#FFFFFF" />
            <circle
              cx="17.8"
              cy="10.2"
              r="2.1"
              fill="#6b1024"
              stroke="#f3cbd3"
              strokeWidth="1.25"
            />
          </svg>
          <span>Observatório Ponto Cego</span>
        </button>

        {/* Zone 2: About + Changelog + Mobile filter drawer button */}
        <div className="flex items-center gap-2 shrink-0">
          {onOpenAbout && (
            <button
              type="button"
              onClick={onOpenAbout}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-neutral-600 hover:text-[#6b1024] bg-[#fafafa] hover:bg-[#faf4f5] border border-[#e2e2e2] hover:border-[#e5c6cd] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Sobre o projeto e autoria"
            >
              <Info className="w-3.5 h-3.5" />
              <span>Sobre</span>
            </button>
          )}

          {onOpenChangelog && (
            <button
              type="button"
              onClick={onOpenChangelog}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-neutral-600 hover:text-[#6b1024] bg-[#fafafa] hover:bg-[#faf4f5] border border-[#e2e2e2] hover:border-[#e5c6cd] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              title="Ver notas de atualização"
            >
              <History className="w-3.5 h-3.5" />
              <span className="font-mono-num font-semibold">{APP_VERSION}</span>
              <span className="hidden sm:inline text-neutral-400">·</span>
              <span className="hidden sm:inline">Novidades</span>
            </button>
          )}

          {onOpenMobileFilters && (
            <button
              type="button"
              onClick={onOpenMobileFilters}
              className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-800 bg-[#f4f4f4] hover:bg-[#e9e9e9] border border-[#e0e0e0] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Abrir filtros"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
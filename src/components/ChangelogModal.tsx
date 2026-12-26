import { useEffect } from 'react';
import { X } from 'lucide-react';
import { CHANGELOG_ENTRIES, ChangeTag } from '../data/changelog';

interface ChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const TAG_STYLES: Record<ChangeTag, { label: string; className: string }> = {
  novo: {
    label: 'Novo',
    className: 'bg-[#faf4f5] text-[#6b1024] border-[#e5c6cd]',
  },
  melhoria: {
    label: 'Melhoria',
    className: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  },
  dados: {
    label: 'Dados',
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  correcao: {
    label: 'Correção',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export function ChangelogModal({ isOpen, onClose }: ChangelogModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="changelog-modal-title"
    >
      <div className="fixed inset-0 bg-neutral-900/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl bg-white border border-[#e5e5e5] rounded-md shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#e5e5e5] bg-[#fafafa]">
          <div>
            <h2
              id="changelog-modal-title"
              className="font-display text-base font-semibold text-neutral-900"
            >
              Notas de Atualização
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Histórico de mudanças na interface, metodologia e base de dados
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded cursor-pointer"
            aria-label="Fechar notas de atualização"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-5">
          {CHANGELOG_ENTRIES.map((entry, idx) => (
            <article
              key={entry.version}
              className={idx > 0 ? 'pt-5 border-t border-[#efefef]' : undefined}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono-num text-[11px] font-semibold px-2 py-0.5 rounded bg-[#6b1024] text-white">
                    {entry.version}
                  </span>
                  <h3 className="font-display text-[13.5px] font-semibold text-neutral-900">
                    {entry.title}
                  </h3>
                </div>
                <span className="font-mono-num text-[11px] text-neutral-500">
                  {entry.date}
                </span>
              </div>

              <ul className="space-y-2 mt-2.5">
                {entry.items.map((item, i) => {
                  const style = TAG_STYLES[item.tag];
                  return (
                    <li key={i} className="flex items-start gap-2 text-xs text-neutral-700 leading-relaxed">
                      <span
                        className={`mt-0.5 px-1.5 py-0.5 text-[10px] font-medium border rounded leading-none shrink-0 ${style.className}`}
                      >
                        {style.label}
                      </span>
                      <span>{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}
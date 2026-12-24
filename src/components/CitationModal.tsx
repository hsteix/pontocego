import { useEffect, useState } from 'react';
import { Check, Copy, X } from 'lucide-react';

interface CitationModalProps {
  isOpen: boolean;
  onClose: () => void;
  scopeTitle: string;
  periodLabel: string;
  filtersSummary: string;
  shareUrl: string;
}

export function CitationModal({
  isOpen,
  onClose,
  scopeTitle,
  periodLabel,
  filtersSummary,
  shareUrl,
}: CitationModalProps) {
  const [copiedKey, setCopiedKey] = useState<'abnt' | 'news' | 'bibtex' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const now = new Date();
  const monthsPt = [
    'jan.',
    'fev.',
    'mar.',
    'abr.',
    'maio',
    'jun.',
    'jul.',
    'ago.',
    'set.',
    'out.',
    'nov.',
    'dez.',
  ];
  const accessDateAbnt = `${now.getDate()} ${monthsPt[now.getMonth()]} ${now.getFullYear()}`;
  const accessDateIso = now.toISOString().slice(0, 10);

  const abnt = `BRASIL. Ministério da Saúde. Sistema de Informações sobre Mortalidade (SIM/DATASUS) — microdados tratados via Base dos Dados. Recorte: ${scopeTitle} (${periodLabel}; ${filtersSummary}). CID-10 X60–X84. Visualização e agregação: Observatório Ponto Cego. Disponível em: ${shareUrl}. Acesso em: ${accessDateAbnt}.`;

  const news = `Fonte: Sistema de Informações sobre Mortalidade (SIM/Ministério da Saúde), via Base dos Dados, com processamento e visualização do Observatório Ponto Cego (${scopeTitle}, ${periodLabel}).`;

  const bibtex = `@misc{observatorio_ponto_cego_${now.getFullYear()},
  author       = {{Brasil. Ministério da Saúde / SIM-DATASUS} and {Base dos Dados}},
  title        = {Observatório Ponto Cego: Mortalidade por lesões autoprovocadas (CID-10 X60--X84) — ${scopeTitle}, ${periodLabel}},
  year         = {${now.getFullYear()}},
  url          = {${shareUrl}},
  note         = {Recorte: ${filtersSummary}. Acesso em: ${accessDateIso}}
}`;

  const handleCopy = async (key: 'abnt' | 'news' | 'bibtex', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
    } catch {
      // Fallback for older browsers / restricted frames
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        setCopiedKey(key);
        window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2200);
      } finally {
        document.body.removeChild(ta);
      }
    }
  };

  const blocks: Array<{
    key: 'abnt' | 'news' | 'bibtex';
    title: string;
    subtitle: string;
    text: string;
    mono?: boolean;
  }> = [
    {
      key: 'abnt',
      title: 'ABNT (Trabalhos acadêmicos)',
      subtitle: 'Formato pronto para TCC, artigos, dissertações e relatórios técnicos.',
      text: abnt,
    },
    {
      key: 'news',
      title: 'Reportagens e redes sociais',
      subtitle: 'Crédito curto para gráficos, matérias e apresentações.',
      text: news,
    },
    {
      key: 'bibtex',
      title: 'BibTeX (LaTeX / Gestores de referência)',
      subtitle: 'Compatível com Overleaf, Zotero e Mendeley.',
      text: bibtex,
      mono: true,
    },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="citation-modal-title"
    >
      <div className="fixed inset-0 bg-neutral-900/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white border border-[#e5e5e5] rounded-md shadow-xl overflow-hidden max-h-[90vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#e5e5e5] bg-[#fafafa]">
          <div>
            <h2
              id="citation-modal-title"
              className="font-display text-base font-semibold text-neutral-900"
            >
              Como citar este recorte
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {scopeTitle} · {periodLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded cursor-pointer"
            aria-label="Fechar janela de citação"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {blocks.map((block) => (
            <div
              key={block.key}
              className="border border-[#e5e5e5] rounded bg-[#fafafa] p-3.5"
            >
              <div className="flex items-start justify-between gap-3 mb-2">
                <div>
                  <h3 className="font-display text-[13px] font-semibold text-neutral-900">
                    {block.title}
                  </h3>
                  <p className="text-[11px] text-neutral-500">{block.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopy(block.key, block.text)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-white bg-[#6b1024] hover:bg-[#54091b] rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedKey === block.key ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copiar</span>
                    </>
                  )}
                </button>
              </div>
              <pre
                className={`text-[11.5px] leading-relaxed text-neutral-800 whitespace-pre-wrap break-words bg-white border border-[#eaeaea] rounded p-3 select-all ${
                  block.mono ? 'font-mono-num text-[11px]' : 'font-sans'
                }`}
              >
                {block.text}
              </pre>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

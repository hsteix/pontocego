import { useEffect } from 'react';
import { BookOpen, Github, Mail, X } from 'lucide-react';

interface AboutModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export function AboutModal({ isOpen, onClose }: AboutModalProps) {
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
      aria-labelledby="about-modal-title"
    >
      <div className="fixed inset-0 bg-neutral-900/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-lg bg-white border border-[#e5e5e5] rounded-md shadow-xl overflow-hidden max-h-[85vh] flex flex-col">
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#e5e5e5] bg-[#fafafa]">
          <div>
            <h2
              id="about-modal-title"
              className="font-display text-base font-semibold text-neutral-900"
            >
              Sobre o Observatório
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Autoria, propósito e trajetória de pesquisa
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded cursor-pointer"
            aria-label="Fechar janela sobre o projeto"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-xs text-neutral-700 leading-relaxed">
          <div className="space-y-2">
            <h3 className="font-display text-[13.5px] font-semibold text-neutral-900">
              Por que &ldquo;Ponto Cego&rdquo;?
            </h3>
            <p>
              O <strong>Observatório Ponto Cego</strong> nasceu para tornar acessível a leitura
              espacial e histórica da mortalidade por lesões autoprovocadas no Brasil (CID-10
              X60–X84), cruzando microdados públicos do <strong>SIM/DATASUS</strong> (via Base dos
              Dados) com a espinha populacional e as malhas oficiais do <strong>IBGE</strong>.
            </p>
            <p>
              Além de mapear taxas e sazonalidade em nível estadual e municipal, o projeto audita o
              que o próprio Estado deixa de registrar — medindo lacunas de preenchimento (Índice de
              Ponto Cego) e o volume de óbitos classificados como intenção indeterminada (Y10–Y34).
            </p>
          </div>

          <div className="pt-4 border-t border-[#efefef] space-y-2.5">
            <h3 className="font-display text-[13.5px] font-semibold text-neutral-900">
              Quem faz
            </h3>
            <p>
              Idealizado e desenvolvido por <strong>André Teixeira</strong>, bacharel em Ciência
              Política pela <strong>UNIRIO</strong> e mestre em Ciência Política (
              <em>Global Politics</em>) pela{' '}
              <strong>Malmö University</strong>, na Suécia (2023). O projeto é independente, sem
              fins lucrativos e voltado à transparência metodológica para pesquisadores, jornalistas
              e gestores públicos.
            </p>

            <div className="p-3 bg-[#fafafa] border border-[#e5e5e5] rounded space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#6b1024]">
                <BookOpen className="w-3.5 h-3.5 shrink-0" />
                <span>Dissertação de Mestrado (Malmö University, 2023)</span>
              </div>
              <p className="font-medium text-neutral-900 text-[12px] leading-snug">
                &ldquo;Suicide in Lithuania: The Consequences of the De-Sovietization Process
                in-between 2000 and 2019&rdquo;
              </p>
              <p className="text-[11.5px] text-neutral-600 leading-relaxed">
                Estudo comparado sobre os determinantes históricos, socioculturais e socioeconômicos
                (PIB, desigualdade de renda/Gini e consumo de álcool) da mortalidade por suicídio na
                Lituânia frente à Letônia e à Estônia no pós-URSS.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#efefef] flex flex-wrap items-center gap-2">
            <a
              href="https://github.com/hsteix/pontocego"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-neutral-800 bg-[#fafafa] hover:bg-[#f2f2f2] border border-[#dcdcdc] rounded transition-colors"
            >
              <Github className="w-3.5 h-3.5" />
              <span>GitHub</span>
            </a>

            <a
              href="mailto:andre.hsteix@gmail.com"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-[#6b1024] bg-[#faf4f5] hover:bg-[#f3e5e8] border border-[#e5c6cd] rounded transition-colors"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>andre.hsteix@gmail.com</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
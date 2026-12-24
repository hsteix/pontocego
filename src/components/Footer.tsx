export function Footer() {
  return (
    <footer className="shrink-0 border-t border-[#e5e5e5] bg-[#fafafa]">
      <div className="max-w-[1600px] mx-auto px-4 lg:px-5 py-2 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-neutral-600">
        <p className="text-center sm:text-left leading-tight">
          Apoio emocional:{' '}
          <strong className="text-neutral-900">CVV — Ligue 188</strong>{' '}
          (gratuito, sigiloso, 24h) ·{' '}
          <a
            href="https://cvv.org.br"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#6b1024] underline hover:text-[#54091b]"
          >
            cvv.org.br
          </a>
        </p>
        <p className="text-[11px] text-neutral-500 whitespace-nowrap shrink-0">
          Fontes: SIM/DATASUS (Base dos Dados) · IBGE · Observatório Ponto Cego
        </p>
      </div>
    </footer>
  );
}

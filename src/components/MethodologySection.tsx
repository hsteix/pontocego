interface MethodologySectionProps {
  populationSourceNote: string;
  preliminaryYears?: number[];
}

export function MethodologySection({
  populationSourceNote,
  preliminaryYears = [2025],
}: MethodologySectionProps) {
  return (
    <section
      id="metodologia"
      className="bg-[#fafafa] border border-[#e5e5e5] rounded-md p-5 sm:p-6 space-y-5"
    >
      <div>
        <h2 className="font-display text-base font-semibold text-neutral-900">
          Metodologia, Fontes e Limitações
        </h2>
        <p className="text-xs text-neutral-600 mt-1 leading-relaxed max-w-3xl">
          Esta plataforma foi desenhada para visualizar dados públicos agregados de mortalidade no
          Brasil com transparência estatística, drill-down por código oficial do IBGE e atualização
          periódica a partir de bases públicas oficiais.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#e5e5e5] text-xs text-neutral-700 leading-relaxed">
        <div>
          <h3 className="font-display text-[13px] font-semibold text-neutral-900 mb-1.5">
            Critério CID-10 e Subnotificação
          </h3>
          <p>
            São considerados os registros de causas básicas entre{' '}
            <strong className="font-mono-num">X60</strong> e{' '}
            <strong className="font-mono-num">X84</strong> (lesões autoprovocadas
            intencionalmente) do Sistema de Informações sobre Mortalidade (SIM/DATASUS). A
            interpretação deve considerar eventual subnotificação e óbitos registrados como eventos
            de intenção indeterminada.
          </p>
        </div>

        <div>
          <h3 className="font-display text-[13px] font-semibold text-neutral-900 mb-1.5">
            População, Médias e Escalas
          </h3>
          <p>{populationSourceNote}</p>
          <p className="mt-2">
            Em municípios pequenos, 1 único registro pode elevar abruptamente a taxa anual por 100
            mil hab. Use o filtro de <strong>Média de 3 ou 5 anos</strong> e a{' '}
            <strong>Escala por Quantis</strong> para reduzir ruído e destacar padrões regionais.
          </p>
        </div>

        <div>
          <h3 className="font-display text-[13px] font-semibold text-neutral-900 mb-1.5">
            Chave IBGE, Raça/Cor e Preliminares
          </h3>
          <p>
            Todas as uniões usam <strong className="font-mono-num">2 dígitos</strong> para UFs e os{' '}
            <strong className="font-mono-num">6 primeiros dígitos</strong> do código IBGE para
            municípios (padrão DATASUS).
          </p>
          <p className="mt-2">
            <strong>Raça/Cor:</strong> registrada de forma padronizada a partir de{' '}
            <strong className="font-mono-num">2000</strong>; antes disso, tende a aparecer como{' '}
            <em>Nulo/Ignorado</em>.
            {preliminaryYears.length > 0 && (
              <>
                {' '}
                <strong>Dados preliminares:</strong> os anos marcados com{' '}
                <strong className="text-[#6b1024]">*</strong> (
                <span className="font-mono-num">{preliminaryYears.join(', ')}</span>) estão
                sujeitos a revisão pelo Ministério da Saúde.
              </>
            )}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6 pt-5 border-t border-[#e5e5e5] text-xs text-neutral-700 leading-relaxed">
        <div className="space-y-2">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900">
            Índice de Ponto Cego (IPC) — Auditoria de Completude
          </h3>
          <p>
            Mede a proporção de óbitos <strong className="font-mono-num">X60–X84</strong> que
            apresentam ao menos <strong>1 lacuna</strong> (preenchimento como{' '}
            <em>Ignorado</em>, nulo ou em branco) entre os quatro campos essenciais:{' '}
            <strong>Raça/Cor</strong>, <strong>Estado Civil</strong>,{' '}
            <strong>Local de Ocorrência</strong> e <strong>Escolaridade</strong>.
          </p>
          <div className="bg-white border border-[#e5e5e5] rounded px-3 py-2 font-mono-num text-[11px] text-neutral-800">
            IPC = (Óbitos com ≥1 lacuna / Total X60–X84 com cobertura) × 100
          </div>
          <p className="text-[11px] text-neutral-600">
            <strong>Escala de Romero &amp; Cunha:</strong>{' '}
            <span className="text-emerald-800 font-medium">Excelente</span> (&lt;5%),{' '}
            <span className="text-teal-800 font-medium">Bom</span> (5–10%),{' '}
            <span className="text-amber-800 font-medium">Regular</span> (10–20%),{' '}
            <span className="text-orange-800 font-medium">Ruim</span> (20–50%) e{' '}
            <span className="text-[#6b1024] font-medium">Muito Ruim</span> (&gt;50%).
          </p>
          <p>
            O indicador audita desigualdades informacionais e a capacidade de registro civil e
            epidemiológico do Estado: lacunas elevadas comprometem o diagnóstico de grupos
            vulneráveis e o direcionamento de políticas públicas.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900">
            Eventos de Intenção Indeterminada (CID-10 Y10–Y34)
          </h3>
          <p>
            Reúne mortes por causas externas nas quais não foi possível determinar se a intenção
            foi acidente, agressão ou lesão autoprovocada.
          </p>
          <div className="bg-white border border-[#e5e5e5] rounded px-3 py-2 font-mono-num text-[11px] text-neutral-800">
            Razão = Y10–Y34 / (X60–X84 + Y10–Y34) × 100
          </div>
          <p>
            Deve ser interpretado como indicador de <strong>possível subclassificação</strong>{' '}
            (e não medida direta de subnotificação), sendo essencial para contextualizar taxas
            aparentemente baixas de <strong className="font-mono-num">X60–X84</strong> em
            territórios com alta proporção de causas indeterminadas.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900">
            Taxas por Pessoa-Tempo e Espinha Populacional
          </h3>
          <p>
            A plataforma adota a espinha populacional completa do IBGE (
            <strong className="font-mono-num">1996–2025</strong>) como universo de referência,
            garantindo que municípios com <strong>0 óbitos</strong> em determinado ano permaneçam
            no denominador estadual, nacional e nas janelas móveis de{' '}
            <strong>3 e 5 anos</strong>.
          </p>
          <div className="bg-white border border-[#e5e5e5] rounded px-3 py-2 font-mono-num text-[11px] text-neutral-800">
            Taxa = (Σ Óbitos na janela / Σ Populações anuais na janela) × 100.000
          </div>
          <p>
            O cálculo acumulado por pessoa-tempo evita distorções causadas por médias de taxas
            anuais ou pela exclusão silenciosa de localidades sem registros no SIM.
          </p>
        </div>

        <div className="space-y-2">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900">
            Filtros Simultâneos (Estimativa Proporcional)
          </h3>
          <p>
            Quando apenas <strong>1 dimensão demográfica</strong> está ativa — mesmo com múltiplas
            categorias selecionadas e somadas (ex.: Preta + Parda) —, o painel retorna a{' '}
            <strong>contagem exata</strong> observada nos dados.
          </p>
<p>
            Quando <strong>2 ou mais dimensões</strong> são combinadas simultaneamente, sem
            cruzamento direto nos microdados agregados, aplica-se{' '}
            <strong>ponderação marginal proporcional</strong> com base nas distribuições da
            própria localidade. Todo resultado obtido por esse método é explicitamente sinalizado
            na interface como estimativa proporcional.
          </p>
        </div>

        <div className="space-y-2 md:col-span-2 pt-4 border-t border-[#ececec]">
          <h3 className="font-display text-[13px] font-semibold text-neutral-900">
            Determinantes Socioeconômicos e Falácia Ecológica
          </h3>
          <p>
            A aba <strong>Determinantes</strong> cruza as taxas estaduais de mortalidade por lesões
            autoprovocadas com indicadores externos oficiais:{' '}
            <strong>PIB per capita</strong> (IBGE), <strong>Índice de Gini</strong> (PNAD
            Contínua/IBGE), <strong>mortalidade atribuível ao álcool</strong> (SIM/DATASUS, CID-10
            F10 e K70), <strong>consumo abusivo de álcool</strong> (Vigitel/MS nas capitais e
            PNS/IBGE por UF), <strong>álcool per capita 15+</strong> (OMS, série nacional) e{' '}
            <strong>população sem religião</strong> (Censo Demográfico/IBGE).
          </p>
          <p>
            Os coeficientes de correlação linear (<strong>Pearson r</strong> e{' '}
            <strong>R²</strong>) medem exclusivamente associações ecológicas entre Unidades da
            Federação em nível agregado. Eles servem para explorar padrões territoriais e levantar
            hipóteses — <strong>não implicam relação causal em nível individual</strong> (falácia
            ecológica).
          </p>
        </div>
      </div>

      <div className="pt-4 border-t border-[#e5e5e5] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="text-neutral-700">
          <strong className="text-neutral-900">Fontes oficiais:</strong>{' '}
          <span className="text-emerald-800 font-medium">
            SIM/DATASUS · Base dos Dados · IBGE (Censo/PNAD) · Vigitel · PNS · OMS
          </span>
        </div>
        <div className="text-[11px] text-neutral-500">
          Municípios ligados pela chave oficial de 6 dígitos (padrão DATASUS)
        </div>
      </div>
    </section>
  );
}
import { useEffect, useState } from 'react';
import { Check, Copy, RefreshCw, Sparkles, X } from 'lucide-react';
import { AnalysisSnapshot, buildFallbackPrompt } from '../lib/analysisSnapshot';

interface AnalysisModalProps {
  isOpen: boolean;
  onClose: () => void;
  snapshot: AnalysisSnapshot;
}

export function AnalysisModal({ isOpen, onClose, snapshot }: AnalysisModalProps) {
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<'analysis' | 'prompt' | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

const filtersKey = snapshot.activeFilters.join('|');

  // Limpa análise anterior quando o recorte muda
  useEffect(() => {
    setAnalysis(null);
    setError(null);
  }, [
    snapshot.territoryName,
    snapshot.periodLabel,
    snapshot.metricLabel,
    filtersKey,
    snapshot.totalDeaths,
  ]);

  if (!isOpen) return null;

  async function handleGenerate() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ snapshot }),
      });
      const data = (await res.json()) as { analysis?: string; error?: string };
      if (!res.ok || !data.analysis) {
        setError(
          data.error ||
            'Não foi possível gerar a análise agora. Use o botão abaixo para copiar o prompt.',
        );
        return;
      }
      setAnalysis(data.analysis);
    } catch {
      setError(
        'Sem conexão com o serviço de análise (em ambiente local sem Vercel CLI, use o botão de copiar prompt).',
      );
    } finally {
      setLoading(false);
    }
  }

  async function copyText(text: string, type: 'analysis' | 'prompt') {
    await navigator.clipboard.writeText(text);
    setCopiedType(type);
    setTimeout(() => setCopiedType(null), 2000);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="analysis-modal-title"
    >
      <div className="fixed inset-0 bg-neutral-900/50" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-white border border-[#e5e5e5] rounded-md shadow-xl overflow-hidden max-h-[88vh] flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-[#e5e5e5] bg-[#fafafa]">
          <div>
            <h2
              id="analysis-modal-title"
              className="font-display text-base font-semibold text-neutral-900 flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#6b1024]" />
              <span>Análise do Recorte</span>
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              {snapshot.territoryName} · {snapshot.periodLabel} · {snapshot.metricLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-500 hover:text-neutral-900 rounded cursor-pointer"
            aria-label="Fechar análise"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs text-neutral-700 leading-relaxed">
          {/* Resumo dos parâmetros */}
          <div className="p-3 bg-[#fafafa] border border-[#e5e5e5] rounded flex flex-wrap gap-x-4 gap-y-1 text-[11.5px]">
            <span>
              <strong>Óbitos:</strong> {snapshot.totalDeaths?.toLocaleString('pt-BR') ?? 'N/D'}
            </span>
            <span>
              <strong>Taxa:</strong>{' '}
              {snapshot.ratePer100k !== null ? `${snapshot.ratePer100k.toFixed(2)} / 100k` : 'N/D'}
            </span>
            {snapshot.blindSpotPct !== undefined && snapshot.blindSpotPct !== null && (
              <span>
                <strong>Ponto Cego:</strong> {snapshot.blindSpotPct.toFixed(1)}%
              </span>
            )}
            {snapshot.activeFilters.length > 0 && (
              <span className="w-full text-neutral-500 mt-0.5">
                Filtros: {snapshot.activeFilters.join(', ')}
              </span>
            )}
          </div>

          {/* Estado inicial */}
          {!analysis && !loading && (
            <div className="py-6 text-center space-y-3">
              <p className="text-neutral-600 max-w-md mx-auto">
                Gere uma leitura técnica aprofundada sobre o que os números deste recorte indicam,
                incluindo avaliação de subnotificação e limites metodológicos.
              </p>
              <button
                type="button"
                onClick={handleGenerate}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#6b1024] hover:bg-[#550d1d] rounded transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Gerar análise profunda</span>
              </button>
            </div>
          )}

          {/* Carregando */}
          {loading && (
            <div className="py-10 text-center space-y-2 text-neutral-500">
              <RefreshCw className="w-5 h-5 animate-spin mx-auto text-[#6b1024]" />
              <p>Analisando indicadores e completude do recorte...</p>
            </div>
          )}

          {/* Erro / Fallback */}
          {error && (
            <div className="p-3.5 bg-amber-50 border border-amber-200 rounded text-amber-900 space-y-2">
              <p className="font-medium">{error}</p>
              <button
                type="button"
                onClick={() => copyText(buildFallbackPrompt(snapshot), 'prompt')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium bg-white hover:bg-amber-100/60 border border-amber-300 rounded cursor-pointer"
              >
                {copiedType === 'prompt' ? (
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>
                  {copiedType === 'prompt'
                    ? 'Prompt copiado!'
                    : 'Copiar prompt estruturado para sua IA'}
                </span>
              </button>
            </div>
          )}

          {/* Resultado */}
          {analysis && !loading && (
            <div className="space-y-3">
              {analysis.split('\n').map((line, i) => {
                const trimmed = line.trim();
                if (!trimmed) return null;
                if (trimmed.startsWith('## ')) {
                  return (
                    <h3
                      key={i}
                      className="font-display text-[13.5px] font-semibold text-[#6b1024] pt-2 first:pt-0"
                    >
                      {trimmed.replace(/^##\s+/, '')}
                    </h3>
                  );
                }
                if (trimmed.startsWith('- ') || trimmed.startsWith('* ')) {
                  return (
                    <p key={i} className="pl-3 border-l-2 border-[#e5c6cd] text-neutral-700">
                      {trimmed.replace(/^[-*]\s+/, '')}
                    </p>
                  );
                }
                return (
                  <p key={i} className="text-neutral-700">
                    {trimmed}
                  </p>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[#e5e5e5] bg-[#fafafa] flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => copyText(buildFallbackPrompt(snapshot), 'prompt')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-neutral-700 hover:text-neutral-900 bg-white hover:bg-neutral-100 border border-[#dcdcdc] rounded cursor-pointer"
          >
            {copiedType === 'prompt' ? (
              <Check className="w-3.5 h-3.5 text-emerald-700" />
            ) : (
              <Copy className="w-3.5 h-3.5" />
            )}
            <span>{copiedType === 'prompt' ? 'Prompt copiado!' : 'Copiar prompt para IA'}</span>
          </button>

          {analysis && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleGenerate}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-neutral-700 bg-white hover:bg-neutral-100 border border-[#dcdcdc] rounded cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Regenerar</span>
              </button>
              <button
                type="button"
                onClick={() => copyText(analysis, 'analysis')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11.5px] font-medium text-white bg-[#6b1024] hover:bg-[#550d1d] rounded cursor-pointer"
              >
                {copiedType === 'analysis' ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedType === 'analysis' ? 'Análise copiada!' : 'Copiar análise'}</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
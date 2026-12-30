import type { IncomingMessage, ServerResponse } from 'http';

interface AnalysisSnapshot {
  territoryName: string;
  territoryLevel: 'Brasil' | 'UF' | 'Município';
  periodLabel: string;
  metricLabel: string;
  activeFilters: string[];
  totalDeaths: number | null;
  ratePer100k: number | null;
  population: number | null;
  referenceRateLabel?: string;
  trendLabel?: string;
  blindSpotPct?: number | null;
  undeterminedDeaths?: number | null;
  topHighlights?: string[];
}

// Limite simples em memória por instância (proteção básica contra spam)
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 min
const RATE_LIMIT_MAX = 6;
const ipHits = new Map<string, number[]>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const timestamps = (ipHits.get(ip) ?? []).filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (timestamps.length >= RATE_LIMIT_MAX) {
    ipHits.set(ip, timestamps);
    return true;
  }
  timestamps.push(now);
  ipHits.set(ip, timestamps);
  return false;
}

function buildServerPrompt(s: AnalysisSnapshot): string {
  const lines = [
    `Território: ${s.territoryName} (${s.territoryLevel})`,
    `Período/Janela: ${s.periodLabel}`,
    `Métrica ativa: ${s.metricLabel}`,
    `Filtros demográficos: ${s.activeFilters.length > 0 ? s.activeFilters.join(', ') : 'Nenhum (total geral)'}`,
    `Óbitos (CID-10 X60–X84): ${s.totalDeaths ?? 'N/D'}`,
    `Taxa por 100 mil hab.: ${s.ratePer100k !== null ? s.ratePer100k.toFixed(2) : 'N/D'}`,
    `População de referência: ${s.population !== null ? s.population.toLocaleString('pt-BR') : 'N/D'}`,
  ];

  if (s.referenceRateLabel) lines.push(`Referência comparativa: ${s.referenceRateLabel}`);
  if (s.trendLabel) lines.push(`Tendência recente: ${s.trendLabel}`);
  if (s.blindSpotPct !== undefined && s.blindSpotPct !== null) {
    lines.push(`Índice de Ponto Cego (lacunas de preenchimento): ${s.blindSpotPct.toFixed(1)}%`);
  }
  if (s.undeterminedDeaths !== undefined && s.undeterminedDeaths !== null) {
    lines.push(`Óbitos por Intenção Indeterminada (CID-10 Y10–Y34): ${s.undeterminedDeaths}`);
  }
  if (s.topHighlights && s.topHighlights.length > 0) {
    lines.push(`Destaques do perfil preenchido: ${s.topHighlights.join(' | ')}`);
  }

  return `Você é um analista sênior de epidemiologia social e ciência política colaborando com o Observatório Ponto Cego (dados públicos do SIM/DATASUS via Base dos Dados + IBGE).

Analise o recorte abaixo com profundidade técnica, linguagem clara e rigor metodológico:

${lines.join('\n')}

Regras obrigatórias:
1. Use APENAS os números fornecidos acima. Nunca invente taxas, anos ou percentuais ausentes.
2. Não afirme causalidade direta (o SIM registra óbitos, não causas subjetivas). Discuta hipóteses estruturais e epidemiológicas com cautela.
3. Se a população for pequena (< 20.000 hab.) ou o volume de óbitos for muito baixo (< 10), explique explicitamente o efeito de denominador pequeno e a instabilidade da taxa.
4. Avalie criticamente a confiabilidade do dado usando o Índice de Ponto Cego e o volume de Y10–Y34 (subnotificação / piso estatístico), quando disponíveis.

Estruture a resposta exatamente nestas 4 seções curtas em português (use subtítulos com ##):
## 1. Leitura do Cenário
## 2. O que esse Padrão Significa
## 3. Qualidade do Registro e Ponto Cego
## 4. Limites da Leitura e Próximas Perguntas`;
}

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined && req.body !== null) {
    return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf-8').trim();
  return raw ? JSON.parse(raw) : {};
}

export default async function handler(req: IncomingMessage & { body?: unknown }, res: ServerResponse) {
  if (req.method !== 'POST') {
    return sendJson(res, 405, { error: 'Método não permitido.', code: 'METHOD_NOT_ALLOWED' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return sendJson(res, 503, {
      error: 'Análise automática temporariamente indisponível. Use a opção de copiar o prompt.',
      code: 'NO_KEY',
    });
  }

  const forwarded = req.headers['x-forwarded-for'];
  const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0])?.trim() || 'unknown';
  if (isRateLimited(ip)) {
    return sendJson(res, 429, {
      error: 'Limite temporário de análises atingido. Aguarde alguns minutos ou copie o prompt para sua IA.',
      code: 'RATE_LIMIT',
    });
  }

  try {
    const payload = (await readJsonBody(req)) as { snapshot?: AnalysisSnapshot };

    if (!payload?.snapshot?.territoryName) {
      return sendJson(res, 400, { error: 'Recorte inválido.', code: 'BAD_REQUEST' });
    }

   const primaryModel = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const modelsToTry = Array.from(new Set([primaryModel, 'gemini-2.5-flash-lite']));
    const prompt = buildServerPrompt(payload.snapshot);

    let lastStatus = 502;
    let lastErrBody = '';

    for (const model of modelsToTry) {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: {
              temperature: 0.35,
              maxOutputTokens: 4096,
            },
          }),
        },
      );

      if (response.ok) {
        const data = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('').trim();
        if (text) {
          return sendJson(res, 200, { analysis: text, model });
        }
        lastStatus = 502;
        lastErrBody = 'EMPTY';
        continue;
      }

      lastStatus = response.status;
      lastErrBody = await response.text().catch(() => '');
      console.error(`Gemini API error (${model}):`, lastStatus, lastErrBody);

      if (lastStatus !== 503 && lastStatus !== 429) break;
    }

    if (lastStatus === 429) {
      return sendJson(res, 429, {
        error: 'A cota gratuita diária de análises foi atingida. Copie o prompt abaixo para rodar na sua própria IA.',
        code: 'QUOTA',
      });
    }

    return sendJson(res, 502, {
      error: `Não foi possível gerar a análise agora (erro ${lastStatus}). Use o botão de copiar prompt como alternativa.`,
      code: 'UPSTREAM',
    });
  } catch (err) {
    console.error('Analyze handler error:', err);
    return sendJson(res, 500, {
      error: 'Erro ao processar a análise. Use o botão de copiar prompt.',
      code: 'INTERNAL',
    });
  }
}
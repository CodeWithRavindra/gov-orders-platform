import { env } from '../config/env.js';
import { LANG_NAMES } from '../config/constants.js';
import { AppError } from '../errors/AppError.js';
import { tokenizeMultilingual } from './embeddingService.js';
import {
  bumpGeminiCooldown,
  extractRetryDelayMs,
  scheduleGeminiSlot,
} from './geminiRateLimiter.js';

export type AiLlmProviderName = 'claude' | 'gemini' | 'auto' | 'extractive';

export interface GroundedEvidenceInput {
  citationTag: string;
  chunkId: string;
  orderId: string;
  orderNumber: string;
  documentTitle: string;
  language: string;
  pageNumber: number | null;
  sectionHeading: string;
  versionId: string;
  excerpt: string;
  score: number;
}

export interface LlmCompletionOutput {
  text: string;
  provider: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export class AiProviderError extends AppError {
  provider: string;
  retryable: boolean;

  constructor(
    message: string,
    {
      provider = 'AI',
      code = 'AI_PROVIDER_ERROR',
      status = 502,
      retryable = true,
    }: { provider?: string; code?: string; status?: number; retryable?: boolean } = {}
  ) {
    super(status, code, message);
    this.provider = provider;
    this.retryable = retryable;
  }
}

async function fetchWithTimeout(url: string, options: RequestInit, timeoutMs: number, provider: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new AiProviderError(`${provider} request timed out after ${timeoutMs}ms`, {
        provider,
        code: 'AI_TIMEOUT',
        status: 504,
        retryable: true,
      });
    }
    throw new AiProviderError((err as Error)?.message || `${provider} network failure`, {
      provider,
      code: 'AI_NETWORK_ERROR',
      status: 503,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function callClaudeMessages(
  systemPrompt: string,
  userPrompt: string,
  options: { timeoutMs?: number; maxTokens?: number } = {}
): Promise<LlmCompletionOutput> {
  if (!env.anthropicApiKey) {
    throw new AiProviderError('Anthropic API key is not configured.', {
      provider: 'Claude',
      code: 'AI_PROVIDER_UNCONFIGURED',
      status: 503,
      retryable: false,
    });
  }

  const model = env.anthropicModel || 'claude-sonnet-5-5';
  const r = await fetchWithTimeout(
    'https://api.anthropic.com/v1/messages',
    {
      method: 'POST',
      headers: {
        'x-api-key': env.anthropicApiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: options.maxTokens || 1200,
        temperature: 0.1,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    },
    options.timeoutMs || 25000,
    'Claude'
  );

  const data = await r.json().catch(() => ({}));
  if (!r.ok) {
    throw new AiProviderError(data?.error?.message || `Claude HTTP ${r.status}`, {
      provider: 'Claude',
      code: r.status === 429 ? 'AI_RATE_LIMITED' : 'AI_API_ERROR',
      status: r.status >= 500 || r.status === 429 ? 503 : 502,
      retryable: r.status === 429 || r.status >= 500,
    });
  }

  const text = Array.isArray(data?.content)
    ? data.content.map((c: { text?: string }) => c.text || '').join('').trim()
    : '';
  if (!text) {
    throw new AiProviderError('Claude returned an empty completion.', {
      provider: 'Claude',
      code: 'AI_EMPTY_RESPONSE',
      status: 502,
      retryable: true,
    });
  }

  return {
    text,
    provider: 'Claude',
    model,
    usage: {
      inputTokens: data?.usage?.input_tokens,
      outputTokens: data?.usage?.output_tokens,
    },
  };
}

export async function callGeminiGenerate(
  systemPrompt: string,
  userPrompt: string,
  options: { timeoutMs?: number; maxTokens?: number } = {}
): Promise<LlmCompletionOutput> {
  if (!env.geminiApiKey) {
    throw new AiProviderError('Gemini API key is not configured.', {
      provider: 'Gemini',
      code: 'AI_PROVIDER_UNCONFIGURED',
      status: 503,
      retryable: false,
    });
  }

  const model = env.geminiModel || 'gemini-3.5-flash-lite';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;

  for (let attempt = 0; attempt < 2; attempt++) {
    await scheduleGeminiSlot();
    const r = await fetchWithTimeout(
      url,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: options.maxTokens || 1200,
          },
        }),
      },
      options.timeoutMs || 25000,
      'Gemini'
    );

    const data = await r.json().catch(() => ({}));
    if (!r.ok) {
      const isRateLimited = r.status === 429;
      const delayMs = extractRetryDelayMs(data, r.headers.get('retry-after')) || (isRateLimited ? 15000 : 0);
      if (isRateLimited && delayMs > 0) {
        bumpGeminiCooldown(delayMs);
        if (attempt === 0 && delayMs <= 20000) {
          await new Promise((resolve) => setTimeout(resolve, delayMs));
          continue;
        }
      }
      throw new AiProviderError(data?.error?.message || `Gemini HTTP ${r.status}`, {
        provider: 'Gemini',
        code: isRateLimited ? 'AI_RATE_LIMITED' : 'AI_API_ERROR',
        status: r.status >= 500 || isRateLimited ? 503 : 502,
        retryable: isRateLimited || r.status >= 500,
      });
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const text = parts.map((p: { text?: string }) => p.text || '').join('').trim();
    if (!text) {
      throw new AiProviderError('Gemini returned an empty completion.', {
        provider: 'Gemini',
        code: 'AI_EMPTY_RESPONSE',
        status: 502,
        retryable: true,
      });
    }

    return {
      text,
      provider: 'Gemini',
      model,
      usage: {
        inputTokens: data?.usageMetadata?.promptTokenCount,
        outputTokens: data?.usageMetadata?.candidatesTokenCount,
      },
    };
  }

  throw new AiProviderError('Gemini request failed after retry.', {
    provider: 'Gemini',
    code: 'AI_RATE_LIMITED',
    status: 503,
    retryable: true,
  });
}

function splitSentencesSafe(text: string): string[] {
  const placeholder = '__DOT__';
  const protectedText = String(text || '')
    .replace(/\b(Rs|No|Sec|Art|Dr|Mr|Ms|St|Dept|Govt|Ref|Clause|\d+)\.\s+/gi, (_, prefix) => `${prefix}${placeholder} `);
  return protectedText
    .split(/(?<=[.!?।])\s+/)
    .map((s) => s.replaceAll(placeholder, '.').trim())
    .filter(Boolean);
}

export function synthesizeExtractiveGroundedAnswer(
  question: string,
  evidence: GroundedEvidenceInput[],
  targetLanguage: string
): LlmCompletionOutput {
  if (!evidence.length) {
    return {
      text: 'INSUFFICIENT_EVIDENCE: The retrieved published government orders do not contain enough evidence to establish an answer.',
      provider: 'ExtractiveGrounded',
      model: 'deterministic-rag-v1',
    };
  }

  const qTokens = new Set(tokenizeMultilingual(question));
  const lines: string[] = [];
  const langMap = LANG_NAMES as Record<string, string>;
  const langName = langMap[targetLanguage] || 'English';

  const top = evidence.slice(0, 3);
  for (const item of top) {
    const sentences = splitSentencesSafe(item.excerpt);
    let bestIdx = 0;
    let bestHits = -1;
    for (let i = 0; i < sentences.length; i++) {
      const sTokens = tokenizeMultilingual(sentences[i]);
      const hits = sTokens.filter((t) => qTokens.has(t)).length;
      if (hits > bestHits) {
        bestHits = hits;
        bestIdx = i;
      }
    }
    let bestSnippet = sentences[bestIdx] || item.excerpt.slice(0, 320);
    if (bestSnippet.length < 140 && bestIdx + 1 < sentences.length) {
      bestSnippet = `${bestSnippet} ${sentences[bestIdx + 1]}`;
    }
    const pageInfo = item.pageNumber ? `, Page ${item.pageNumber}` : '';
    lines.push(
      `According to ${item.documentTitle} (${item.orderNumber}, Section: ${item.sectionHeading}${pageInfo}) [${item.citationTag}]: ${bestSnippet}`
    );
  }

  const header =
    targetLanguage !== 'en' && top[0].language !== targetLanguage
      ? `Grounded explanation (requested language: ${langName}; citing verified published text in ${langMap[top[0].language] || top[0].language}):\n\n`
      : '';

  return {
    text: `${header}${lines.join('\n\n')}`,
    provider: 'ExtractiveGrounded',
    model: 'deterministic-rag-v1',
  };
}

export function synthesizeExtractiveSummaryAndFaqs(params: {
  title: string;
  orderNumber: string;
  department: string;
  category: string;
  effectiveDate?: string | null;
  issueDate?: string | null;
  states: string[];
  language: string;
  chunks: Array<{ sectionHeading: string; pageNumber: number | null; text: string }>;
}) {
  const keyPoints = params.chunks.slice(0, 5).map((c) => {
    const sentences = splitSentencesSafe(c.text);
    const firstSentence = sentences[0] || c.text.slice(0, 220);
    const pageSuffix = c.pageNumber ? ` (Page ${c.pageNumber})` : '';
    return `${c.sectionHeading}${pageSuffix}: ${firstSentence}`;
  });

  const lead = params.chunks[0]?.text.slice(0, 380).trim() || params.title;
  const summary =
    `${params.title} (${params.orderNumber}) issued by ${params.department} under category ${params.category}` +
    (params.states.length ? ` applies to ${params.states.join(', ')}. ` : '. ') +
    lead;

  const faqs: Array<{ question: string; answer: string; citationRef: string }> = [
    {
      question: `Which department issued ${params.orderNumber} and what does it cover?`,
      answer: `${params.title} (${params.orderNumber}) was issued by ${params.department} (${params.category}). ${lead}`,
      citationRef: `${params.chunks[0]?.sectionHeading || 'General Provisions'}${params.chunks[0]?.pageNumber ? `, Page ${params.chunks[0].pageNumber}` : ''}`,
    },
    {
      question: `Which states or territories and dates apply to ${params.orderNumber}?`,
      answer:
        `Applicable regions: ${params.states.length ? params.states.join(', ') : 'Not specified'}. ` +
        `Issue Date: ${params.issueDate || 'Not specified'}; Effective Date: ${params.effectiveDate || 'Not specified'}.`,
      citationRef: 'Official Order Metadata',
    },
  ];

  if (params.chunks.length > 1) {
    const c2 = params.chunks[1];
    faqs.push({
      question: `What key provision appears under "${c2.sectionHeading}"?`,
      answer: c2.text.slice(0, 320).trim(),
      citationRef: `${c2.sectionHeading}${c2.pageNumber ? `, Page ${c2.pageNumber}` : ''}`,
    });
  }

  return {
    summary,
    keyPoints,
    faqs,
    provider: 'ExtractiveGrounded',
    model: 'deterministic-rag-v1',
  };
}

export type LlmCallerOverride = (args: {
  provider: string;
  systemPrompt: string;
  userPrompt: string;
}) => Promise<LlmCompletionOutput>;

export async function generateGroundedCompletion(args: {
  systemPrompt: string;
  userPrompt: string;
  preferredProvider?: AiLlmProviderName;
  llmOverride?: LlmCallerOverride;
}): Promise<LlmCompletionOutput | null> {
  const pref = args.preferredProvider || env.aiLlmProvider || 'auto';

  if (args.llmOverride) {
    return args.llmOverride({
      provider: pref,
      systemPrompt: args.systemPrompt,
      userPrompt: args.userPrompt,
    });
  }

  if (pref === 'extractive') return null;

  if (pref === 'claude') {
    if (!env.anthropicApiKey) return null;
    return callClaudeMessages(args.systemPrompt, args.userPrompt);
  }

  if (pref === 'gemini') {
    if (!env.geminiApiKey) return null;
    return callGeminiGenerate(args.systemPrompt, args.userPrompt);
  }

  // 'auto': Claude first (initial LLM provider), optional Gemini if Claude key absent
  if (env.anthropicApiKey) {
    return callClaudeMessages(args.systemPrompt, args.userPrompt);
  }
  if (env.geminiApiKey) {
    return callGeminiGenerate(args.systemPrompt, args.userPrompt);
  }

  return null;
}

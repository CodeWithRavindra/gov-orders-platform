import { env } from '../config/env.js';
import { LANG_NAMES } from '../config/constants.js';
import {
  bumpGeminiCooldown,
  extractRetryDelayMs,
  scheduleGeminiSlot,
} from './geminiRateLimiter.js';

export class TranslationProviderError extends Error {
  constructor(message, { provider, code = 'PROVIDER_ERROR', status = 500, retryable = false } = {}) {
    super(message);
    this.name = 'TranslationProviderError';
    this.provider = provider;
    this.code = code;
    this.status = status;
    this.retryable = retryable;
  }
}

async function fetchWithTimeout(url, options, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new TranslationProviderError(`Request timed out after ${timeoutMs}ms`, {
        code: 'TIMEOUT',
        status: 504,
        retryable: true,
      });
    }
    throw new TranslationProviderError(err?.message || 'Network failure', {
      code: 'NETWORK_ERROR',
      status: 503,
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

async function withRetries(
  fn,
  { maxRetries = 2, baseDelayMs = 600, maxRetryWaitMs = 5000, provider }
) {
  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastErr = err;
      const retryable = err?.retryable !== false;
      if (!retryable || attempt === maxRetries) break;
      const computedWaitMs = err?.retryAfterMs
        ? err.retryAfterMs
        : err?.retryAfterSeconds
          ? err.retryAfterSeconds * 1000
          : baseDelayMs * Math.pow(2, attempt);
      await new Promise((r) => setTimeout(r, Math.min(maxRetryWaitMs, computedWaitMs)));
    }
  }
  if (lastErr instanceof TranslationProviderError) throw lastErr;
  throw new TranslationProviderError(lastErr?.message || 'Provider call failed', { provider });
}

export function createAnthropicProvider() {
  const model = env.anthropicModel || 'claude-sonnet-5-5';
  const name = 'Claude';

  return {
    name,
    model,
    async translate({ text, sourceCode, targetCode, glossaryEntries = [], timeoutMs = 25000 }) {
      const srcName = LANG_NAMES[sourceCode] || 'English';
      const tgtName = LANG_NAMES[targetCode] || targetCode;

      const glossaryBlock = glossaryEntries.length
        ? `\nOfficial Terminology Glossary (use these exact translations):\n${glossaryEntries
            .map((g) => `- "${g.sourceTerm}" => "${g.targetTerm}"`)
            .join('\n')}`
        : '';

      const systemPrompt =
        'You are a certified translator of Indian government orders. Translate faithfully and formally. ' +
        'Preserve numbers, dates, government reference numbers, names, section numbering, legal references, tables, headings, and placeholders like [[GOV_0]]. ' +
        'Output only the translation.' +
        glossaryBlock;

      return withRetries(
        async () => {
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
                max_tokens: 4000,
                system: systemPrompt,
                messages: [
                  {
                    role: 'user',
                    content: `Translate from ${srcName} into ${tgtName}:\n\n${text}`,
                  },
                ],
              }),
            },
            timeoutMs
          );

          const j = await r.json().catch(() => ({}));
          if (!r.ok) {
            const retryable = r.status === 429 || r.status >= 500;
            const err = new TranslationProviderError(j.error?.message || `Claude API HTTP ${r.status}`, {
              provider: name,
              code: r.status === 429 ? 'RATE_LIMITED' : 'API_ERROR',
              status: r.status,
              retryable,
            });
            const ra = Number(r.headers.get('retry-after'));
            if (ra) err.retryAfterSeconds = ra;
            throw err;
          }

          const out = (j.content || []).map((c) => c.text || '').join('').trim();
          if (!out) {
            throw new TranslationProviderError('Claude returned empty translation output.', {
              provider: name,
              code: 'EMPTY_OUTPUT',
              retryable: false,
            });
          }
          return { text: out, provider: name, model };
        },
        { maxRetries: 2, provider: name }
      );
    },
  };
}

export function createMyMemoryProvider() {
  const name = 'MyMemory';
  const model = 'mymemory-rest-v1';

  return {
    name,
    model,
    async translate({ text, sourceCode, targetCode, timeoutMs = 12000 }) {
      const chunks = String(text || '').match(/[\s\S]{1,450}(?:\s|$)/g) || [];
      const out = [];

      for (const chunk of chunks) {
        if (!chunk.trim()) {
          out.push(chunk);
          continue;
        }
        const translatedChunk = await withRetries(
          async () => {
            const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}&langpair=${encodeURIComponent(
              sourceCode
            )}|${encodeURIComponent(targetCode)}`;
            const r = await fetchWithTimeout(url, { method: 'GET' }, timeoutMs);
            if (r.status === 429) {
              const err = new TranslationProviderError('MyMemory rate limit exceeded', {
                provider: name,
                code: 'RATE_LIMITED',
                status: 429,
                retryable: true,
              });
              const ra = Number(r.headers.get('retry-after'));
              if (ra) err.retryAfterSeconds = ra;
              throw err;
            }
            if (!r.ok) {
              throw new TranslationProviderError(`MyMemory HTTP ${r.status}`, {
                provider: name,
                code: 'HTTP_ERROR',
                status: r.status,
                retryable: r.status >= 500,
              });
            }
            const j = await r.json().catch(() => ({}));
            const translated = j.responseData?.translatedText;
            if (!translated || j.responseStatus === 429 || /^MYMEMORY WARNING/i.test(translated)) {
              const isRate = j.responseStatus === 429 || /LIMIT|QUOTA|WARNING/i.test(translated || '');
              throw new TranslationProviderError(
                translated || j.responseDetails || 'MyMemory translation service unavailable',
                {
                  provider: name,
                  code: isRate ? 'RATE_LIMITED' : 'SERVICE_UNAVAILABLE',
                  status: isRate ? 429 : 503,
                  retryable: !isRate,
                }
              );
            }
            return translated + (/\n$/.test(chunk) ? '\n' : ' ');
          },
          { maxRetries: 2, provider: name }
        );
        out.push(translatedChunk);
      }

      return { text: out.join('').trim(), provider: name, model };
    },
  };
}

function buildGlossaryBlock(glossaryEntries = []) {
  if (!glossaryEntries.length) return '';
  return `\nOfficial Terminology Glossary (use these exact translations):\n${glossaryEntries
    .map((g) => `- "${g.sourceTerm}" => "${g.targetTerm}"`)
    .join('\n')}`;
}

export function createGeminiProvider() {
  const model = env.geminiModel || 'gemini-3.5-flash-lite';
  const name = 'Gemini';

  async function invokeGemini({ systemPrompt, userPrompt, responseMimeType, maxOutputTokens = 4000, timeoutMs = 25000 }) {
    return withRetries(
      async () => {
        await scheduleGeminiSlot();
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
          model
        )}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
        const generationConfig = { temperature: 0.1, maxOutputTokens };
        if (responseMimeType) {
          generationConfig.responseMimeType = responseMimeType;
        }
        const r = await fetchWithTimeout(
          url,
          {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
              generationConfig,
            }),
          },
          timeoutMs
        );

        const j = await r.json().catch(() => ({}));
        if (!r.ok) {
          const isRateLimited = r.status === 429;
          const retryable = isRateLimited || r.status >= 500;
          const err = new TranslationProviderError(j.error?.message || `Gemini API HTTP ${r.status}`, {
            provider: name,
            code: isRateLimited ? 'RATE_LIMITED' : 'API_ERROR',
            status: r.status,
            retryable,
          });
          const parsedDelayMs = extractRetryDelayMs(j, r.headers.get('retry-after'));
          if (parsedDelayMs) {
            err.retryAfterMs = parsedDelayMs;
            if (isRateLimited) bumpGeminiCooldown(parsedDelayMs);
          } else if (isRateLimited) {
            err.retryAfterMs = 15000;
            bumpGeminiCooldown(15000);
          }
          throw err;
        }

        const out = (j.candidates?.[0]?.content?.parts || [])
          .map((p) => p.text || '')
          .join('')
          .trim();
        if (!out) {
          throw new TranslationProviderError('Gemini returned empty translation output.', {
            provider: name,
            code: 'EMPTY_OUTPUT',
            retryable: false,
          });
        }
        return { text: out, provider: name, model };
      },
      { maxRetries: 3, maxRetryWaitMs: 65000, provider: name }
    );
  }

  return {
    name,
    model,
    async translate({ text, sourceCode, targetCode, glossaryEntries = [], timeoutMs = 25000 }) {
      const srcName = LANG_NAMES[sourceCode] || 'English';
      const tgtName = LANG_NAMES[targetCode] || targetCode;
      const systemPrompt =
        'You are a certified translator of Indian government orders. Translate faithfully and formally. ' +
        'Preserve numbers, dates, government reference numbers, names, section numbering, legal references, tables, headings, and placeholders like [[GOV_0]]. ' +
        'Output only the translation.' +
        buildGlossaryBlock(glossaryEntries);

      return invokeGemini({
        systemPrompt,
        userPrompt: `Translate from ${srcName} into ${tgtName}:\n\n${text}`,
        maxOutputTokens: 4000,
        timeoutMs,
      });
    },
    async translateBatch({ items, sourceCode, targetCode, glossaryEntries = [], timeoutMs = 45000 }) {
      if (!Array.isArray(items) || !items.length) {
        return { translations: new Map(), provider: name, model };
      }
      const srcName = LANG_NAMES[sourceCode] || 'English';
      const tgtName = LANG_NAMES[targetCode] || targetCode;
      const systemPrompt =
        `You are a certified translator of Indian government orders. Translate every item from ${srcName} into ${tgtName} faithfully and formally. ` +
        'Preserve numbers, dates, government reference numbers, names, section numbering, legal references, tables, headings, and placeholders like [[GOV_0]]. ' +
        'Return strictly valid JSON matching {"translations":[{"key":"<key>","text":"<translated_text>"}]} preserving each input key exactly.' +
        buildGlossaryBlock(glossaryEntries);

      const res = await invokeGemini({
        systemPrompt,
        userPrompt: JSON.stringify({ items: items.map((it) => ({ key: String(it.key), text: it.text })) }),
        responseMimeType: 'application/json',
        maxOutputTokens: 8192,
        timeoutMs,
      });

      const translations = new Map();
      let parsed = null;
      try {
        parsed = JSON.parse(res.text);
      } catch {
        const match = res.text.match(/\{[\s\S]*\}/);
        if (match) {
          parsed = JSON.parse(match[0]);
        }
      }

      const list = Array.isArray(parsed?.translations) ? parsed.translations : [];
      for (const entry of list) {
        if (entry && entry.key != null && typeof entry.text === 'string' && entry.text.trim()) {
          translations.set(String(entry.key), entry.text.trim());
        }
      }

      return { translations, provider: name, model };
    },
  };
}

export function getTranslationProvider(preferred) {
  if (preferred === 'Claude' && env.anthropicApiKey) {
    return createAnthropicProvider();
  }
  if (preferred === 'Gemini' && env.geminiApiKey) {
    return createGeminiProvider();
  }
  if (preferred === 'MyMemory') {
    return createMyMemoryProvider();
  }
  if (env.anthropicApiKey) return createAnthropicProvider();
  if (env.geminiApiKey) return createGeminiProvider();
  return createMyMemoryProvider();
}

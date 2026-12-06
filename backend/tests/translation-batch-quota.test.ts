import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bumpGeminiCooldown,
  extractRetryDelayMs,
  resetGeminiRateLimiterForTests,
} from '../src/services/geminiRateLimiter.js';
import { translateFields } from '../src/services/translateService.js';
import { createGeminiProvider } from '../src/services/translationProvidersService.js';

describe('Translation Batching & Gemini Rate-Limit Handling', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    resetGeminiRateLimiterForTests();
  });

  it('extracts retry delay ms from Gemini 429 messages, RetryInfo details, and Retry-After header', () => {
    expect(
      extractRetryDelayMs({
        error: {
          message:
            'You exceeded your current quota... Please retry in 4.378651395s.',
        },
      })
    ).toBe(4879);

    expect(
      extractRetryDelayMs({
        error: {
          message: 'Quota exceeded',
          details: [{ '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '3s' }],
        },
      })
    ).toBe(3500);

    expect(extractRetryDelayMs(null, '6')).toBe(6500);
  });

  it('batches title + multiple uncached paragraphs into one API call and excludes exact TM matches', async () => {
    const batchCalls: Array<Array<{ key: string; text: string }>> = [];
    const singleCalls: string[] = [];

    const mockProvider = {
      name: 'MockGemini',
      model: 'mock-batch-v1',
      async translate({ text }: { text: string }) {
        singleCalls.push(text);
        return { text: `SINGLE:${text}`, provider: 'MockGemini', model: 'mock-batch-v1' };
      },
      async translateBatch({ items }: { items: Array<{ key: string; text: string }> }) {
        batchCalls.push(items);
        const translations = new Map<string, string>();
        for (const it of items) {
          translations.set(it.key, `HI:${it.text}`);
        }
        return { translations, provider: 'MockGemini', model: 'mock-batch-v1' };
      },
    };

    const tmList = [
      {
        id: 'tm-1',
        sourceLanguage: 'en',
        targetLanguage: 'hi',
        sourceText: 'Paragraph two cached.',
        normalizedSource: 'paragraph two cached.',
        translatedText: 'अनुच्छेद दो कैश से।',
        orderNumber: 'ORD-TM',
        version: 1,
        approvedBy: 'Reviewer',
      },
    ];

    const res = await translateFields(
      'Official Circular Title',
      'Paragraph one uncached.\n\nParagraph two cached.\n\nParagraph three uncached.',
      'hi',
      'en',
      { provider: mockProvider, tmList, glossary: [] }
    );

    expect(singleCalls.length).toBe(0);
    expect(batchCalls.length).toBe(1);
    expect(batchCalls[0].map((i) => i.key)).toEqual(['title', '0', '2']);

    expect(res.title).toBe('HI:Official Circular Title');
    expect(res.paragraphs[0].translated).toBe('HI:Paragraph one uncached.');
    expect(res.paragraphs[1].status).toBe('tm_exact');
    expect(res.paragraphs[1].translated).toBe('अनुच्छेद दो कैश से।');
    expect(res.paragraphs[2].translated).toBe('HI:Paragraph three uncached.');
  });

  it('does not fan out per-paragraph fallback calls when translateBatch fails with 429 RATE_LIMITED', async () => {
    let singleCallCount = 0;
    const rateLimitedProvider = {
      name: 'Gemini',
      model: 'gemini-3.5-flash-lite',
      async translate() {
        singleCallCount += 1;
        return { text: 'should-not-run', provider: 'Gemini', model: 'gemini-3.5-flash-lite' };
      },
      async translateBatch() {
        const err = new Error('Quota exceeded: 15 RPM limit') as Error & {
          code?: string;
          status?: number;
        };
        err.code = 'RATE_LIMITED';
        err.status = 429;
        throw err;
      },
    };

    const res = await translateFields(
      'Test Title',
      'Para 1.\n\nPara 2.\n\nPara 3.',
      'hi',
      'en',
      { provider: rateLimitedProvider, tmList: [], glossary: [] }
    );

    expect(singleCallCount).toBe(0);
    expect(res.status).toBe('failed');
    expect(res.error).toContain('Quota exceeded');
  });

  it('automatically retries Gemini 429 rate-limit once retry delay passes and parses batch JSON output', async () => {
    let callCount = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            error: {
              message: 'Quota exceeded for free_tier_requests. Please retry in 0.05s.',
            },
          }),
          { status: 429, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      translations: [
                        { key: 'title', text: 'शीर्षक' },
                        { key: '0', text: 'पहला अनुच्छेद' },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    bumpGeminiCooldown(1);
    const gemini = createGeminiProvider();
    const out = await gemini.translateBatch({
      items: [
        { key: 'title', text: 'Title' },
        { key: '0', text: 'First paragraph' },
      ],
      sourceCode: 'en',
      targetCode: 'hi',
    });

    expect(callCount).toBe(2);
    expect(out.translations.get('title')).toBe('शीर्षक');
    expect(out.translations.get('0')).toBe('पहला अनुच्छेद');
  });
});

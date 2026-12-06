import { getCollections } from '../models/collections.js';
import { detectSourceLanguage } from './langDetectService.js';
import { getTranslationProvider } from './translationProvidersService.js';
import {
  analyzeTranslationQuality,
  findExactTmMatch,
  findSimilarTmSuggestions,
  matchGlossaryEntries,
  protectEntitiesAndGlossary,
  restoreProtectedEntities,
  splitParagraphs,
} from './translationQualityService.js';

export { detectSourceLanguage };

function buildInitialResult(paragraph, index, sourceCode, targetCode, tmList, glossary) {
  const tmSuggestions = findSimilarTmSuggestions(tmList, paragraph, sourceCode, targetCode);
  const glossaryMatches = matchGlossaryEntries(glossary, paragraph, sourceCode, targetCode);

  if (sourceCode === targetCode) {
    return {
      resolved: {
        index,
        source: paragraph,
        translated: paragraph,
        status: 'translated',
        provider: 'SourceMatch',
        model: 'passthrough',
        error: null,
        tmMatch: null,
        tmSuggestions: [],
        glossaryMatches: [],
      },
      tmSuggestions: [],
      glossaryMatches: [],
    };
  }

  const exact = findExactTmMatch(tmList, paragraph, sourceCode, targetCode);
  if (exact) {
    return {
      resolved: {
        index,
        source: paragraph,
        translated: exact.translatedText,
        status: 'tm_exact',
        provider: 'TranslationMemory',
        model: `tm-v${exact.version || 1}`,
        error: null,
        tmMatch: {
          type: 'exact',
          similarity: 100,
          memoryId: exact.id,
          orderNumber: exact.orderNumber,
          version: exact.version || 1,
          approvedBy: exact.approvedBy,
        },
        tmSuggestions,
        glossaryMatches,
      },
      tmSuggestions,
      glossaryMatches,
    };
  }

  return { resolved: null, tmSuggestions, glossaryMatches };
}

async function translateSingleWithProvider({
  paragraph,
  index,
  sourceCode,
  targetCode,
  tmSuggestions,
  glossaryMatches,
  activeProvider,
}) {
  try {
    const useTokenGuard = activeProvider.name !== 'Claude' && activeProvider.name !== 'Gemini';
    let textToSend = paragraph;
    let replacements = [];

    if (useTokenGuard) {
      const guarded = protectEntitiesAndGlossary(paragraph, glossaryMatches);
      textToSend = guarded.protectedText;
      replacements = guarded.replacements;
    }

    const res = await activeProvider.translate({
      text: textToSend,
      sourceCode,
      targetCode,
      glossaryEntries: glossaryMatches,
    });

    const finalText = useTokenGuard
      ? restoreProtectedEntities(res.text, replacements)
      : res.text;

    return {
      index,
      source: paragraph,
      translated: finalText,
      status: 'translated',
      provider: res.provider,
      model: res.model,
      error: null,
      tmMatch: null,
      tmSuggestions,
      glossaryMatches,
    };
  } catch (err) {
    return {
      index,
      source: paragraph,
      translated: '',
      status: 'failed',
      provider: err?.provider || activeProvider.name,
      model: activeProvider.model,
      error: err?.message || 'Paragraph translation failed',
      tmMatch: null,
      tmSuggestions,
      glossaryMatches,
    };
  }
}

export async function translateParagraph({
  paragraph,
  index,
  sourceCode,
  targetCode,
  tmList = [],
  glossary = [],
  provider,
}) {
  const initial = buildInitialResult(paragraph, index, sourceCode, targetCode, tmList, glossary);
  if (initial.resolved) return initial.resolved;

  const activeProvider = provider || getTranslationProvider();
  return translateSingleWithProvider({
    paragraph,
    index,
    sourceCode,
    targetCode,
    tmSuggestions: initial.tmSuggestions,
    glossaryMatches: initial.glossaryMatches,
    activeProvider,
  });
}

function chunkBatchItems(items, maxItems = 20, maxChars = 5000) {
  const chunks = [];
  let current = [];
  let charCount = 0;

  for (const item of items) {
    const len = String(item.source || '').length;
    if (current.length > 0 && (current.length >= maxItems || charCount + len > maxChars)) {
      chunks.push(current);
      current = [];
      charCount = 0;
    }
    current.push(item);
    charCount += len;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

export async function translateIndexedItems({
  items,
  sourceCode,
  targetCode,
  provider,
}) {
  const activeProvider = provider || getTranslationProvider();
  const out = new Map();
  if (!items.length) return out;

  if (typeof activeProvider.translateBatch === 'function') {
    const chunks = chunkBatchItems(items);
    for (const chunk of chunks) {
      const mergedGlossaryMap = new Map();
      for (const item of chunk) {
        for (const g of item.glossaryMatches || []) {
          const gKey = `${g.sourceTerm}=>${g.targetTerm}`;
          if (!mergedGlossaryMap.has(gKey)) mergedGlossaryMap.set(gKey, g);
        }
      }

      try {
        const batchRes = await activeProvider.translateBatch({
          items: chunk.map((it) => ({ key: it.key, text: it.source })),
          sourceCode,
          targetCode,
          glossaryEntries: [...mergedGlossaryMap.values()],
        });

        for (const it of chunk) {
          const translated = batchRes.translations.get(it.key);
          if (translated) {
            out.set(it.key, {
              index: it.index,
              source: it.source,
              translated,
              status: 'translated',
              provider: batchRes.provider || activeProvider.name,
              model: batchRes.model || activeProvider.model,
              error: null,
              tmMatch: null,
              tmSuggestions: it.tmSuggestions,
              glossaryMatches: it.glossaryMatches,
            });
          } else {
            out.set(
              it.key,
              await translateSingleWithProvider({
                paragraph: it.source,
                index: it.index,
                sourceCode,
                targetCode,
                tmSuggestions: it.tmSuggestions,
                glossaryMatches: it.glossaryMatches,
                activeProvider,
              })
            );
          }
        }
      } catch (err) {
        const isRateLimit = err?.code === 'RATE_LIMITED' || err?.status === 429;
        if (isRateLimit) {
          for (const it of chunk) {
            out.set(it.key, {
              index: it.index,
              source: it.source,
              translated: '',
              status: 'failed',
              provider: err?.provider || activeProvider.name,
              model: activeProvider.model,
              error: err?.message || 'Rate limit exceeded',
              tmMatch: null,
              tmSuggestions: it.tmSuggestions,
              glossaryMatches: it.glossaryMatches,
            });
          }
        } else {
          for (const it of chunk) {
            out.set(
              it.key,
              await translateSingleWithProvider({
                paragraph: it.source,
                index: it.index,
                sourceCode,
                targetCode,
                tmSuggestions: it.tmSuggestions,
                glossaryMatches: it.glossaryMatches,
                activeProvider,
              })
            );
          }
        }
      }
    }
    return out;
  }

  for (const it of items) {
    out.set(
      it.key,
      await translateSingleWithProvider({
        paragraph: it.source,
        index: it.index,
        sourceCode,
        targetCode,
        tmSuggestions: it.tmSuggestions,
        glossaryMatches: it.glossaryMatches,
        activeProvider,
      })
    );
  }
  return out;
}

export async function translateParagraphSubset({
  paragraphs,
  indices,
  sourceCode,
  targetCode,
  tmList = [],
  glossary = [],
  provider,
}) {
  const results = new Map();
  const pendingItems = [];

  for (const idx of indices) {
    const src = paragraphs[idx];
    const initial = buildInitialResult(src, idx, sourceCode, targetCode, tmList, glossary);
    if (initial.resolved) {
      results.set(idx, initial.resolved);
    } else {
      pendingItems.push({
        key: String(idx),
        index: idx,
        source: src,
        tmSuggestions: initial.tmSuggestions,
        glossaryMatches: initial.glossaryMatches,
      });
    }
  }

  const translatedMap = await translateIndexedItems({
    items: pendingItems,
    sourceCode,
    targetCode,
    provider,
  });

  for (const it of pendingItems) {
    results.set(it.index, translatedMap.get(it.key));
  }
  return results;
}

export async function translateFields(title, content, code, sourceCode = 'en', options = {}) {
  const resolvedSource =
    !sourceCode || sourceCode === 'auto'
      ? detectSourceLanguage(`${title}\n\n${content}`).code
      : sourceCode;

  const now = new Date().toISOString();

  let tmList = options.tmList;
  let glossary = options.glossary;
  if (!tmList || !glossary) {
    const cols = await getCollections();
    const [tmDocs, glDocs] = await Promise.all([
      tmList ? Promise.resolve(tmList) : cols.translationMemory.find().toArray(),
      glossary ? Promise.resolve(glossary) : cols.glossary.find().toArray(),
    ]);
    tmList = tmDocs;
    glossary = glDocs;
  }

  const provider = options.provider || getTranslationProvider(options.preferredProvider);

  if (resolvedSource === code) {
    const paras = splitParagraphs(content).map((p, i) => ({
      index: i,
      source: p,
      translated: p,
      status: 'translated',
      provider: 'SourceMatch',
      model: 'passthrough',
      error: null,
      tmMatch: null,
      tmSuggestions: [],
      glossaryMatches: [],
    }));
    return {
      sourceTitle: title,
      sourceText: content,
      sourceLanguage: resolvedSource,
      title,
      text: content,
      status: 'pending',
      provider: 'SourceMatch',
      engine: 'SourceMatch',
      model: 'passthrough',
      paragraphs: paras,
      quality: analyzeTranslationQuality({
        sourceTitle: title,
        sourceContent: content,
        translatedTitle: title,
        translatedText: content,
        sourceCode: resolvedSource,
        targetCode: code,
        paragraphResults: paras,
        glossary,
      }),
      error: null,
      createdAt: now,
      updatedAt: now,
    };
  }

  const srcParagraphs = splitParagraphs(content);
  const titleInitial = buildInitialResult(title, -1, resolvedSource, code, tmList, glossary);
  const paraInitials = srcParagraphs.map((p, i) =>
    buildInitialResult(p, i, resolvedSource, code, tmList, glossary)
  );

  const pendingItems = [];
  if (!titleInitial.resolved) {
    pendingItems.push({
      key: 'title',
      index: -1,
      source: title,
      tmSuggestions: titleInitial.tmSuggestions,
      glossaryMatches: titleInitial.glossaryMatches,
    });
  }
  for (let i = 0; i < srcParagraphs.length; i++) {
    if (!paraInitials[i].resolved) {
      pendingItems.push({
        key: String(i),
        index: i,
        source: srcParagraphs[i],
        tmSuggestions: paraInitials[i].tmSuggestions,
        glossaryMatches: paraInitials[i].glossaryMatches,
      });
    }
  }

  const translatedMap = await translateIndexedItems({
    items: pendingItems,
    sourceCode: resolvedSource,
    targetCode: code,
    provider,
  });

  const titleRes = titleInitial.resolved || translatedMap.get('title');
  const paragraphResults = [];
  for (let i = 0; i < srcParagraphs.length; i++) {
    const pRes = paraInitials[i].resolved || translatedMap.get(String(i));
    paragraphResults.push(pRes);
    await options.onParagraphDone?.(i + 1, srcParagraphs.length, pRes);
  }

  const anyFailed = titleRes.status === 'failed' || paragraphResults.some((p) => p.status === 'failed');
  const allFailed =
    titleRes.status === 'failed' &&
    (!paragraphResults.length || paragraphResults.every((p) => p.status === 'failed'));

  const translatedBody = paragraphResults
    .map((p) => (p.status === 'failed' ? p.source : p.translated))
    .join('\n\n')
    .trim();

  const quality = analyzeTranslationQuality({
    sourceTitle: title,
    sourceContent: content,
    translatedTitle: titleRes.translated || '',
    translatedText: translatedBody,
    sourceCode: resolvedSource,
    targetCode: code,
    paragraphResults,
    glossary,
  });

  const firstErr = titleRes.error || paragraphResults.find((p) => p.error)?.error || null;

  const usedProvider =
    paragraphResults.find((p) => p.provider && p.provider !== 'TranslationMemory')?.provider ||
    titleRes.provider ||
    provider.name;
  const usedModel =
    paragraphResults.find((p) => p.model && !p.model.startsWith('tm-'))?.model ||
    titleRes.model ||
    provider.model;

  return {
    sourceTitle: title,
    sourceText: content,
    sourceLanguage: resolvedSource,
    title: titleRes.status === 'failed' ? '' : titleRes.translated,
    text: allFailed ? '' : translatedBody,
    status: allFailed ? 'failed' : 'pending',
    provider: usedProvider,
    engine: usedProvider,
    model: usedModel,
    paragraphs: paragraphResults,
    titleTmMatch: titleRes.tmMatch,
    titleTmSuggestions: titleRes.tmSuggestions,
    quality,
    error: anyFailed ? firstErr || 'One or more paragraphs failed translation.' : null,
    createdAt: now,
    updatedAt: now,
  };
}

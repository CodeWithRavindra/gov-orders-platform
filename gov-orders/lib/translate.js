import { db } from './db';
import { detectSourceLanguage } from './langDetect';
import { getTranslationProvider } from './translationProviders';
import {
  analyzeTranslationQuality,
  findExactTmMatch,
  findSimilarTmSuggestions,
  matchGlossaryEntries,
  protectEntitiesAndGlossary,
  restoreProtectedEntities,
  splitParagraphs,
} from './translationQuality';

export { detectSourceLanguage };

/**
 * Translates a single paragraph using Translation Memory (exact match),
 * Government Glossary enforcement, Protected Entity tokens, and configured Provider.
 */
export async function translateParagraph({
  paragraph,
  index,
  sourceCode,
  targetCode,
  tmList = [],
  glossary = [],
  provider,
}) {
  const tmSuggestions = findSimilarTmSuggestions(tmList, paragraph, sourceCode, targetCode);
  const glossaryMatches = matchGlossaryEntries(glossary, paragraph, sourceCode, targetCode);

  if (sourceCode === targetCode) {
    return {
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
    };
  }

  const exact = findExactTmMatch(tmList, paragraph, sourceCode, targetCode);
  if (exact) {
    return {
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
    };
  }

  const activeProvider = provider || getTranslationProvider();

  try {
    const useTokenGuard = activeProvider.name !== 'Claude';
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

/**
 * Full intelligent document translation for one target language:
 * - Auto-detects sourceLanguage if 'auto'
 * - Translates title and content paragraph-by-paragraph
 * - Uses Translation Memory & Government Glossary
 * - Runs quality, untranslated, missing content, and consistency checks
 * - NEVER auto-approves or auto-publishes (always status 'pending' or 'failed')
 */
export async function translateFields(title, content, code, sourceCode = 'en', options = {}) {
  const resolvedSource =
    !sourceCode || sourceCode === 'auto'
      ? detectSourceLanguage(`${title}\n\n${content}`).code
      : sourceCode;

  const now = new Date().toISOString();
  const data = options.dbSnapshot || db.get();
  const tmList = data.translationMemory || [];
  const glossary = data.glossary || [];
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

  const titleRes = await translateParagraph({
    paragraph: title,
    index: -1,
    sourceCode: resolvedSource,
    targetCode: code,
    tmList,
    glossary,
    provider,
  });

  const srcParagraphs = splitParagraphs(content);
  const paragraphResults = [];

  for (let i = 0; i < srcParagraphs.length; i++) {
    const pRes = await translateParagraph({
      paragraph: srcParagraphs[i],
      index: i,
      sourceCode: resolvedSource,
      targetCode: code,
      tmList,
      glossary,
      provider,
    });
    paragraphResults.push(pRes);
    options.onParagraphDone?.(i + 1, srcParagraphs.length, pRes);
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

  const firstErr =
    titleRes.error || paragraphResults.find((p) => p.error)?.error || null;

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
    status: allFailed ? 'failed' : 'pending', // Never auto-approve!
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

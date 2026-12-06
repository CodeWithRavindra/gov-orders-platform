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

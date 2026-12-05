import crypto from 'crypto';
import { getCollections } from '../models/collections.js';
import { detectSourceLanguage } from './langDetectService.js';
import { translateFields, translateParagraph } from './translateService.js';
import { getTranslationProvider } from './translationProvidersService.js';
import { analyzeTranslationQuality, splitParagraphs } from './translationQualityService.js';

const g = globalThis;
const activeRunners = (g.__translationJobRunners ??= new Set());

export async function enqueueTranslationJob({
  orderId,
  targetLanguages = [],
  actor = null,
  onlyFailed = false,
  preferredProvider = null,
}) {
  const { orders, translationJobs } = await getCollections();
  const order = await orders.findOne({ id: orderId });
  if (!order) throw new Error('Order not found for translation job');

  const langs = targetLanguages.length ? targetLanguages : order.languages || [];
  const srcParas = splitParagraphs(order.content);
  const paraCount = Math.max(1, srcParas.length);
  const now = new Date().toISOString();

  const perLanguage = {};
  for (const l of langs) {
    perLanguage[l] = {
      status: 'queued',
      completedParagraphs: 0,
      totalParagraphs: paraCount,
      provider: null,
      model: null,
      error: null,
      startedAt: null,
      completedAt: null,
    };
  }

  const job = {
    id: 'job-' + crypto.randomUUID().slice(0, 8),
    orderId: order.id,
    orderNumber: order.number,
    sourceLanguage: order.sourceLanguage || 'en',
    targetLanguages: langs,
    onlyFailed: Boolean(onlyFailed),
    preferredProvider: preferredProvider || null,
    status: 'queued',
    progress: {
      totalUnits: langs.length * paraCount,
      completedUnits: 0,
      failedUnits: 0,
      percent: 0,
    },
    perLanguage,
    error: null,
    createdBy: actor?.name || 'System',
    createdById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  };

  await translationJobs.insertOne(job);
  await orders.updateOne({ id: order.id }, { $set: { lastJobId: job.id } });

  setTimeout(() => {
    runTranslationJob(job.id).catch(() => {});
  }, 15);

  return job;
}

export async function runTranslationJob(jobId) {
  if (activeRunners.has(jobId)) return;
  activeRunners.add(jobId);

  try {
    const { orders, translationJobs, translationMemory, glossary } = await getCollections();
    let job = await translationJobs.findOne({ id: jobId });
    if (!job) return;

    const order = await orders.findOne({ id: job.orderId });
    if (!order) {
      await translationJobs.updateOne(
        { id: jobId },
        {
          $set: {
            status: 'failed',
            error: 'Associated order not found.',
            updatedAt: new Date().toISOString(),
          },
        }
      );
      return;
    }

    if (!order.sourceLanguage || order.sourceLanguage === 'auto') {
      const det = detectSourceLanguage(`${order.title}\n\n${order.content}`);
      await orders.updateOne(
        { id: order.id },
        { $set: { sourceLanguage: det.code, detectedSourceLanguage: det } }
      );
      order.sourceLanguage = det.code;
    }

    await translationJobs.updateOne(
      { id: jobId },
      { $set: { status: 'running', updatedAt: new Date().toISOString() } }
    );

    const provider = getTranslationProvider(job.preferredProvider);
    const srcParas = splitParagraphs(order.content);
    const totalParas = Math.max(1, srcParas.length);
    const [tmList, glList] = await Promise.all([
      translationMemory.find().toArray(),
      glossary.find().toArray(),
    ]);

    let completedUnits = 0;
    let failedUnits = 0;
    let failedLangCount = 0;

    for (const lang of job.targetLanguages) {
      job = await translationJobs.findOne({ id: jobId });
      const currentOrder = await orders.findOne({ id: job.orderId });
      const existingTr = currentOrder?.translations?.[lang];

      if (job.onlyFailed && existingTr && existingTr.status !== 'failed' && !existingTr.error) {
        completedUnits += totalParas;
        const nextPercent = Math.round(
          (completedUnits / Math.max(1, job.targetLanguages.length * totalParas)) * 100
        );
        await translationJobs.updateOne(
          { id: jobId },
          {
            $set: {
              [`perLanguage.${lang}`]: {
                ...job.perLanguage[lang],
                status: 'skipped',
                completedParagraphs: totalParas,
                provider: existingTr.provider || existingTr.engine,
                model: existingTr.model || null,
                completedAt: new Date().toISOString(),
              },
              progress: {
                totalUnits: job.targetLanguages.length * totalParas,
                completedUnits,
                failedUnits,
                percent: nextPercent,
              },
              updatedAt: new Date().toISOString(),
            },
          }
        );
        continue;
      }

      await translationJobs.updateOne(
        { id: jobId },
        {
          $set: {
            [`perLanguage.${lang}.status`]: 'running',
            [`perLanguage.${lang}.startedAt`]: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          },
        }
      );

      let result;
      if (
        job.onlyFailed &&
        existingTr &&
        Array.isArray(existingTr.paragraphs) &&
        existingTr.paragraphs.some((p) => p.status === 'failed')
      ) {
        const srcLang = currentOrder.sourceLanguage || 'en';
        let nextTitle = existingTr.title;
        if (!nextTitle?.trim()) {
          const tRes = await translateParagraph({
            paragraph: currentOrder.title,
            index: -1,
            sourceCode: srcLang,
            targetCode: lang,
            tmList,
            glossary: glList,
            provider,
          });
          if (tRes.status !== 'failed') nextTitle = tRes.translated;
        }

        const updatedParas = [];
        for (let i = 0; i < existingTr.paragraphs.length; i++) {
          const p = existingTr.paragraphs[i];
          if (p.status === 'failed') {
            const retried = await translateParagraph({
              paragraph: srcParas[i] || p.source,
              index: i,
              sourceCode: srcLang,
              targetCode: lang,
              tmList,
              glossary: glList,
              provider,
            });
            updatedParas.push(retried);
          } else {
            updatedParas.push(p);
          }
        }

        const anyFail = updatedParas.some((p) => p.status === 'failed') || !nextTitle?.trim();
        const body = updatedParas.map((p) => (p.status === 'failed' ? p.source : p.translated)).join('\n\n').trim();
        const quality = analyzeTranslationQuality({
          sourceTitle: currentOrder.title,
          sourceContent: currentOrder.content,
          translatedTitle: nextTitle || '',
          translatedText: body,
          sourceCode: srcLang,
          targetCode: lang,
          paragraphResults: updatedParas,
          glossary: glList,
        });

        result = {
          ...existingTr,
          title: nextTitle,
          text: body,
          status: anyFail && updatedParas.every((p) => p.status === 'failed') ? 'failed' : 'pending',
          paragraphs: updatedParas,
          quality,
          error: anyFail ? updatedParas.find((p) => p.error)?.error || 'Partial retry error' : null,
          updatedAt: new Date().toISOString(),
        };
      } else {
        result = await translateFields(
          currentOrder.title,
          currentOrder.content,
          lang,
          currentOrder.sourceLanguage || 'en',
          {
            tmList,
            glossary: glList,
            provider,
            onParagraphDone: async (doneCount) => {
              const soFar = completedUnits + doneCount;
              await translationJobs.updateOne(
                { id: jobId },
                {
                  $set: {
                    [`perLanguage.${lang}.completedParagraphs`]: doneCount,
                    progress: {
                      totalUnits: job.targetLanguages.length * totalParas,
                      completedUnits: soFar,
                      failedUnits,
                      percent: Math.min(
                        99,
                        Math.round((soFar / Math.max(1, job.targetLanguages.length * totalParas)) * 100)
                      ),
                    },
                    updatedAt: new Date().toISOString(),
                  },
                }
              );
            },
          }
        );
      }

      const orderUpdate = { [`translations.${lang}`]: result };
      if (currentOrder.status === 'extracted') orderUpdate.status = 'review';
      await orders.updateOne({ id: currentOrder.id }, { $set: orderUpdate });

      const langFailed = result.status === 'failed' || Boolean(result.error);
      if (result.status === 'failed') {
        failedLangCount += 1;
        failedUnits += totalParas;
      } else {
        completedUnits += totalParas;
      }

      await translationJobs.updateOne(
        { id: jobId },
        {
          $set: {
            [`perLanguage.${lang}`]: {
              ...job.perLanguage[lang],
              status: result.status === 'failed' ? 'failed' : langFailed ? 'partial_failed' : 'completed',
              completedParagraphs: totalParas,
              provider: result.provider || result.engine,
              model: result.model || null,
              error: result.error || null,
              completedAt: new Date().toISOString(),
            },
            progress: {
              totalUnits: job.targetLanguages.length * totalParas,
              completedUnits,
              failedUnits,
              percent: Math.round(
                ((completedUnits + failedUnits) / Math.max(1, job.targetLanguages.length * totalParas)) * 100
              ),
            },
            updatedAt: new Date().toISOString(),
          },
        }
      );
    }

    const latest = await translationJobs.findOne({ id: jobId });
    const anyPartial = Object.values(latest?.perLanguage || {}).some(
      (x) => x.status === 'failed' || x.status === 'partial_failed'
    );
    const finalStatus =
      failedLangCount === job.targetLanguages.length
        ? 'failed'
        : anyPartial
        ? 'partial_failed'
        : 'completed';
    const doneAt = new Date().toISOString();

    await translationJobs.updateOne(
      { id: jobId },
      {
        $set: {
          status: finalStatus,
          'progress.percent': 100,
          completedAt: doneAt,
          updatedAt: doneAt,
        },
      }
    );
  } finally {
    activeRunners.delete(jobId);
  }
}

import crypto from 'crypto';
import { db } from './db';
import { detectSourceLanguage } from './langDetect';
import { translateFields, translateParagraph } from './translate';
import { getTranslationProvider } from './translationProviders';
import { analyzeTranslationQuality, splitParagraphs } from './translationQuality';

const g = globalThis;
const activeRunners = (g.__translationJobRunners ??= new Set());

export function enqueueTranslationJob({
  orderId,
  targetLanguages = [],
  actor = null,
  onlyFailed = false,
  preferredProvider = null,
}) {
  const d = db.get();
  const order = d.orders.find((o) => o.id === orderId);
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

  if (!Array.isArray(d.translationJobs)) d.translationJobs = [];
  d.translationJobs.unshift(job);
  if (d.translationJobs.length > 100) d.translationJobs = d.translationJobs.slice(0, 100);
  order.lastJobId = job.id;
  db.save(d);

  setTimeout(() => {
    runTranslationJob(job.id).catch(() => {});
  }, 15);

  return job;
}

export async function runTranslationJob(jobId) {
  if (activeRunners.has(jobId)) return;
  activeRunners.add(jobId);

  try {
    let d = db.get();
    let job = d.translationJobs.find((j) => j.id === jobId);
    if (!job) return;

    const order = d.orders.find((o) => o.id === job.orderId);
    if (!order) {
      job.status = 'failed';
      job.error = 'Associated order not found.';
      job.updatedAt = new Date().toISOString();
      db.save(d);
      return;
    }

    if (!order.sourceLanguage || order.sourceLanguage === 'auto') {
      const det = detectSourceLanguage(`${order.title}\n\n${order.content}`);
      order.sourceLanguage = det.code;
      order.detectedSourceLanguage = det;
    }

    job.status = 'running';
    job.updatedAt = new Date().toISOString();
    db.save(d);

    const provider = getTranslationProvider(job.preferredProvider);
    const srcParas = splitParagraphs(order.content);
    const totalParas = Math.max(1, srcParas.length);

    let completedUnits = 0;
    let failedUnits = 0;
    let failedLangCount = 0;

    for (const lang of job.targetLanguages) {
      d = db.get();
      job = d.translationJobs.find((j) => j.id === jobId);
      const currentOrder = d.orders.find((o) => o.id === job.orderId);
      const existingTr = currentOrder.translations?.[lang];

      if (job.onlyFailed && existingTr && existingTr.status !== 'failed' && !existingTr.error) {
        job.perLanguage[lang] = {
          ...job.perLanguage[lang],
          status: 'skipped',
          completedParagraphs: totalParas,
          provider: existingTr.provider || existingTr.engine,
          model: existingTr.model || null,
          completedAt: new Date().toISOString(),
        };
        completedUnits += totalParas;
        job.progress = {
          totalUnits: job.targetLanguages.length * totalParas,
          completedUnits,
          failedUnits,
          percent: Math.round((completedUnits / Math.max(1, job.targetLanguages.length * totalParas)) * 100),
        };
        job.updatedAt = new Date().toISOString();
        db.save(d);
        continue;
      }

      job.perLanguage[lang].status = 'running';
      job.perLanguage[lang].startedAt = new Date().toISOString();
      job.updatedAt = new Date().toISOString();
      db.save(d);

      let result;
      if (job.onlyFailed && existingTr && Array.isArray(existingTr.paragraphs) && existingTr.paragraphs.some((p) => p.status === 'failed')) {
        // Retry only failed paragraphs (plus title if missing)
        const snapshot = db.get();
        const tmList = snapshot.translationMemory || [];
        const glossary = snapshot.glossary || [];
        const srcLang = currentOrder.sourceLanguage || 'en';

        let nextTitle = existingTr.title;
        if (!nextTitle?.trim()) {
          const tRes = await translateParagraph({
            paragraph: currentOrder.title,
            index: -1,
            sourceCode: srcLang,
            targetCode: lang,
            tmList,
            glossary,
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
              glossary,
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
          glossary,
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
            provider,
            onParagraphDone: (doneCount) => {
              const snap = db.get();
              const jRef = snap.translationJobs.find((j) => j.id === jobId);
              if (jRef?.perLanguage?.[lang]) {
                jRef.perLanguage[lang].completedParagraphs = doneCount;
                const soFar = completedUnits + doneCount;
                jRef.progress = {
                  totalUnits: jRef.targetLanguages.length * totalParas,
                  completedUnits: soFar,
                  failedUnits,
                  percent: Math.min(99, Math.round((soFar / Math.max(1, jRef.targetLanguages.length * totalParas)) * 100)),
                };
                jRef.updatedAt = new Date().toISOString();
                db.save(snap);
              }
            },
          }
        );
      }

      d = db.get();
      job = d.translationJobs.find((j) => j.id === jobId);
      const ordSave = d.orders.find((o) => o.id === job.orderId);
      ordSave.translations[lang] = result;
      if (ordSave.status === 'extracted') ordSave.status = 'review';

      const langFailed = result.status === 'failed' || Boolean(result.error);
      if (result.status === 'failed') {
        failedLangCount += 1;
        failedUnits += totalParas;
      } else {
        completedUnits += totalParas;
      }

      job.perLanguage[lang] = {
        ...job.perLanguage[lang],
        status: result.status === 'failed' ? 'failed' : langFailed ? 'partial_failed' : 'completed',
        completedParagraphs: totalParas,
        provider: result.provider || result.engine,
        model: result.model || null,
        error: result.error || null,
        completedAt: new Date().toISOString(),
      };
      job.progress = {
        totalUnits: job.targetLanguages.length * totalParas,
        completedUnits,
        failedUnits,
        percent: Math.round(((completedUnits + failedUnits) / Math.max(1, job.targetLanguages.length * totalParas)) * 100),
      };
      job.updatedAt = new Date().toISOString();
      db.save(d);
    }

    d = db.get();
    job = d.translationJobs.find((j) => j.id === jobId);
    const anyPartial = Object.values(job.perLanguage).some((x) => x.status === 'failed' || x.status === 'partial_failed');
    job.status =
      failedLangCount === job.targetLanguages.length
        ? 'failed'
        : anyPartial
        ? 'partial_failed'
        : 'completed';
    job.progress.percent = 100;
    job.completedAt = new Date().toISOString();
    job.updatedAt = job.completedAt;
    db.save(d);
  } finally {
    activeRunners.delete(jobId);
  }
}

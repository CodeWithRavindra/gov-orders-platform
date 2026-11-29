import crypto from 'crypto';

export function splitParagraphs(text) {
  const normalized = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return [];
  return normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export function normalizeForTm(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeWords(text) {
  return normalizeForTm(text)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

export function computeSimilarity(a, b) {
  const na = normalizeForTm(a);
  const nb = normalizeForTm(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  const wa = new Set(tokenizeWords(na));
  const wb = new Set(tokenizeWords(nb));
  if (!wa.size || !wb.size) return 0;

  let overlap = 0;
  for (const w of wa) if (wb.has(w)) overlap += 1;
  const union = new Set([...wa, ...wb]).size;
  return union ? overlap / union : 0;
}

export function findExactTmMatch(tmList = [], sourceText, sourceLanguage, targetLanguage) {
  const norm = normalizeForTm(sourceText);
  if (!norm) return null;
  const matches = tmList
    .filter(
      (m) =>
        m.normalizedSource === norm &&
        m.sourceLanguage === sourceLanguage &&
        m.targetLanguage === targetLanguage
    )
    .sort((a, b) => (b.version || 1) - (a.version || 1));
  return matches[0] || null;
}

export function findSimilarTmSuggestions(tmList = [], sourceText, sourceLanguage, targetLanguage, limit = 3) {
  const norm = normalizeForTm(sourceText);
  if (!norm || norm.length < 8) return [];
  const candidates = [];
  for (const m of tmList) {
    if (m.sourceLanguage !== sourceLanguage || m.targetLanguage !== targetLanguage) continue;
    if (m.normalizedSource === norm) continue;
    const sim = computeSimilarity(norm, m.normalizedSource);
    if (sim >= 0.45) {
      candidates.push({
        memoryId: m.id,
        sourceText: m.sourceText,
        translatedText: m.translatedText,
        similarity: Math.round(sim * 100),
        orderNumber: m.orderNumber,
        version: m.version || 1,
        approvedBy: m.approvedBy,
      });
    }
  }
  candidates.sort((a, b) => b.similarity - a.similarity);
  return candidates.slice(0, limit);
}

export function recordApprovedTranslationMemory(data, order, lang, approver) {
  if (!Array.isArray(data.translationMemory)) data.translationMemory = [];
  const t = order.translations?.[lang];
  if (!t || !t.text?.trim()) return 0;

  const srcLang = order.sourceLanguage || 'en';
  const pairs = [];

  if (order.title?.trim() && t.title?.trim()) {
    pairs.push({ src: order.title.trim(), tgt: t.title.trim() });
  }

  const srcParas = splitParagraphs(order.content);
  const tgtParas = splitParagraphs(t.text);
  if (srcParas.length === tgtParas.length && srcParas.length > 0) {
    for (let i = 0; i < srcParas.length; i++) {
      pairs.push({ src: srcParas[i], tgt: tgtParas[i] });
    }
  } else if (order.content?.trim()) {
    pairs.push({ src: order.content.trim(), tgt: t.text.trim() });
  }

  let saved = 0;
  const now = new Date().toISOString();

  for (const p of pairs) {
    const norm = normalizeForTm(p.src);
    if (!norm || norm.length < 3) continue;
    const existing = data.translationMemory.find(
      (m) => m.normalizedSource === norm && m.sourceLanguage === srcLang && m.targetLanguage === lang
    );
    if (existing) {
      if (existing.translatedText !== p.tgt) {
        existing.translatedText = p.tgt;
        existing.version = (existing.version || 1) + 1;
        existing.approvedBy = approver?.name || 'Reviewer';
        existing.approvedById = approver?.id || null;
        existing.orderId = order.id;
        existing.orderNumber = order.number;
        existing.updatedAt = now;
        saved += 1;
      }
    } else {
      data.translationMemory.push({
        id: 'tm-' + crypto.randomUUID().slice(0, 8),
        sourceText: p.src,
        normalizedSource: norm,
        sourceLanguage: srcLang,
        targetLanguage: lang,
        translatedText: p.tgt,
        approvedBy: approver?.name || 'Reviewer',
        approvedById: approver?.id || null,
        orderId: order.id,
        orderNumber: order.number,
        version: 1,
        createdAt: now,
        updatedAt: now,
      });
      saved += 1;
    }
  }

  return saved;
}

export function matchGlossaryEntries(glossary = [], text, sourceLanguage, targetLanguage) {
  const matches = [];
  const lower = String(text || '').toLowerCase();
  for (const g of glossary) {
    if ((g.sourceLanguage || 'en') !== sourceLanguage) continue;
    const targetTerm = g.translations?.[targetLanguage];
    if (!g.sourceTerm || !targetTerm) continue;
    if (lower.includes(g.sourceTerm.toLowerCase())) {
      matches.push({
        id: g.id,
        sourceTerm: g.sourceTerm,
        targetTerm,
        category: g.category || 'Official',
      });
    }
  }
  return matches.sort((a, b) => b.sourceTerm.length - a.sourceTerm.length);
}

/**
 * Protects government reference numbers, dates, legal section citations, and glossary terms
 * with opaque tokens before passing to machine translation, then restores them cleanly.
 */
export function protectEntitiesAndGlossary(text, glossaryMatches = []) {
  let working = String(text || '');
  const replacements = [];

  const addToken = (originalValue) => {
    const idx = replacements.length;
    const token = `[[GOV_${idx}]]`;
    replacements.push({ token, idx, value: originalValue });
    return token;
  };

  // 1. Government reference numbers (e.g. 14/2026-HFW, G.O.(Ms).No.123, F.No. 12-4/2026)
  working = working.replace(
    /\b(?:G\.O\.[^\s,;)]+|F\.No\.?\s*[A-Za-z0-9\-/]+|No\.?\s*[A-Za-z0-9\-/]+|\d{1,5}\/\d{4}(?:-[A-Za-z0-9]+)*)\b/g,
    (m) => addToken(m)
  );

  // 2. Dates (DD/MM/YYYY, YYYY-MM-DD, DD-MM-YYYY)
  working = working.replace(/\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/g, (m) => addToken(m));

  // 3. Glossary terms (replace longest first)
  for (const g of glossaryMatches) {
    const escaped = g.sourceTerm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(`\\b${escaped}\\b`, 'gi');
    working = working.replace(re, () => addToken(g.targetTerm));
  }

  return { protectedText: working, replacements };
}

export function restoreProtectedEntities(translatedText, replacements = []) {
  let out = String(translatedText || '');
  for (const r of replacements) {
    const re = new RegExp(`\\[\\[\\s*GOV_${r.idx}\\s*\\]\\]`, 'gi');
    out = out.replace(re, r.value);
  }
  return out;
}

export function extractCriticalTokens(text) {
  const s = String(text || '');
  const refs = s.match(/\b(?:\d{1,5}\/\d{4}(?:-[A-Za-z0-9]+)*|\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]\d{2,4})\b/g) || [];
  const nums = s.match(/\b\d+(?:[.,]\d+)?\b/g) || [];
  const secPrefix = (s.match(/^\s*(?:\d+(?:\.\d+)*\.|\([a-z0-9]+\))/i) || [])[0]?.trim() || null;
  return {
    refs: Array.from(new Set(refs)),
    nums: Array.from(new Set(nums)),
    secPrefix,
  };
}

export function analyzeTranslationQuality({
  sourceTitle,
  sourceContent,
  translatedTitle,
  translatedText,
  sourceCode,
  targetCode,
  paragraphResults = [],
  glossary = [],
}) {
  const srcParas = splitParagraphs(sourceContent);
  const tgtParas = splitParagraphs(translatedText);
  const untranslatedParagraphs = [];
  const missingContent = [];
  const consistencyIssues = [];

  if (!String(translatedTitle || '').trim() && String(sourceTitle || '').trim()) {
    missingContent.push('Translated title is empty.');
  }
  if (!String(translatedText || '').trim() && String(sourceContent || '').trim()) {
    missingContent.push('Translated body text is empty.');
  }

  if (srcParas.length !== tgtParas.length && srcParas.length > 0) {
    missingContent.push(
      `Paragraph count mismatch: source has ${srcParas.length} paragraph(s), translation has ${tgtParas.length}.`
    );
  }

  const pairCount = Math.min(srcParas.length, tgtParas.length);
  for (let i = 0; i < pairCount; i++) {
    const sp = srcParas[i];
    const tp = tgtParas[i];

    if (sourceCode !== targetCode && sp.length > 15 && normalizeForTm(sp) === normalizeForTm(tp)) {
      untranslatedParagraphs.push(i + 1);
    } else if (sourceCode === 'en' && targetCode !== 'en' && tp.length > 20) {
      const asciiLetters = (tp.match(/[A-Za-z]/g) || []).length;
      const nonSpace = tp.replace(/\s+/g, '').length;
      if (nonSpace > 0 && asciiLetters / nonSpace > 0.72) {
        untranslatedParagraphs.push(i + 1);
      }
    }

    const ratio = tp.length / Math.max(1, sp.length);
    if (sp.length > 30 && (ratio < 0.25 || ratio > 3.8)) {
      missingContent.push(`Paragraph ${i + 1} length ratio anomaly (${Math.round(ratio * 100)}% of source).`);
    }

    const crit = extractCriticalTokens(sp);
    for (const ref of crit.refs) {
      if (!tp.includes(ref)) {
        consistencyIssues.push(`Paragraph ${i + 1} missing reference/date "${ref}".`);
      }
    }
    for (const num of crit.nums) {
      if (!tp.includes(num)) {
        consistencyIssues.push(`Paragraph ${i + 1} missing number "${num}".`);
      }
    }
    if (crit.secPrefix && !tp.trim().startsWith(crit.secPrefix)) {
      consistencyIssues.push(`Paragraph ${i + 1} missing leading numbering "${crit.secPrefix}".`);
    }

    const gMatches = matchGlossaryEntries(glossary, sp, sourceCode, targetCode);
    for (const gm of gMatches) {
      if (!tp.toLowerCase().includes(gm.targetTerm.toLowerCase())) {
        consistencyIssues.push(
          `Paragraph ${i + 1} should use approved glossary term "${gm.targetTerm}" for "${gm.sourceTerm}".`
        );
      }
    }
  }

  const failedParas = paragraphResults.filter((p) => p.status === 'failed').length;
  if (failedParas > 0) {
    missingContent.push(`${failedParas} paragraph(s) failed during machine translation.`);
  }

  let score = 100;
  score -= failedParas * 25;
  score -= untranslatedParagraphs.length * 18;
  score -= missingContent.length * 12;
  score -= Math.min(35, consistencyIssues.length * 6);
  score = Math.max(0, Math.min(100, score));

  const rating = score >= 85 ? 'good' : score >= 60 ? 'fair' : 'needs_review';

  return {
    score,
    rating,
    untranslatedParagraphs,
    missingContent,
    consistencyIssues: Array.from(new Set(consistencyIssues)),
  };
}

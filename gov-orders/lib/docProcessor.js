import os from 'os';
import path from 'path';
import { pathToFileURL } from 'url';
import mammoth from 'mammoth';

function decodeHtmlEntities(str) {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

export function normalizeStructuredText(raw) {
  if (!raw) return '';
  const lines = String(raw).replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let prevBlank = false;

  for (const line of lines) {
    const trimmed = line.replace(/[ \t]+/g, ' ').trim();
    if (!trimmed) {
      if (!prevBlank && out.length > 0) {
        out.push('');
        prevBlank = true;
      }
      continue;
    }
    prevBlank = false;
    out.push(trimmed);
  }

  return out.join('\n').trim();
}

function htmlToStructuredText(html) {
  let text = String(html || '');
  // Number ordered lists explicitly to preserve legal/order clause numbering
  text = text.replace(/<ol[^>]*>([\s\S]*?)<\/ol>/gi, (_, inner) => {
    let idx = 0;
    return (
      '\n' +
      inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, liBody) => {
        idx += 1;
        return `\n${idx}. ${liBody.replace(/<[^>]+>/g, ' ').trim()}\n`;
      }) +
      '\n'
    );
  });

  text = text.replace(/<ul[^>]*>([\s\S]*?)<\/ul>/gi, (_, inner) => {
    return (
      '\n' +
      inner.replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, (__, liBody) => {
        return `\n• ${liBody.replace(/<[^>]+>/g, ' ').trim()}\n`;
      }) +
      '\n'
    );
  });

  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|h[1-6]|div|tr|li)>/gi, '\n\n')
    .replace(/<\/td>/gi, '  ')
    .replace(/<[^>]+>/g, '');

  return normalizeStructuredText(decodeHtmlEntities(text));
}

export async function extractDocx(buffer) {
  try {
    const htmlRes = await mammoth.convertToHtml({ buffer });
    let text = htmlToStructuredText(htmlRes.value);
    if (!text) {
      const rawRes = await mammoth.extractRawText({ buffer });
      text = normalizeStructuredText(rawRes.value);
    }

    const nonWs = text.replace(/\s+/g, '').length;
    if (nonWs < 3) {
      return {
        ok: false,
        method: 'docx',
        isScanned: false,
        text: '',
        pageCount: null,
        wordCount: 0,
        error: 'DOCX file did not contain extractable text.',
      };
    }

    return {
      ok: true,
      method: 'docx',
      isScanned: false,
      text,
      pageCount: null,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      error: null,
    };
  } catch (e) {
    return {
      ok: false,
      method: 'docx',
      isScanned: false,
      text: '',
      pageCount: null,
      wordCount: 0,
      error: e?.message || 'DOCX extraction failed.',
    };
  }
}

class NodeCanvasFactory {
  constructor(createCanvas) {
    this.createCanvas = createCanvas;
  }
  create(width, height) {
    const canvas = this.createCanvas(Math.ceil(width), Math.ceil(height));
    const context = canvas.getContext('2d');
    return { canvas, context };
  }
  reset(canvasAndContext, width, height) {
    canvasAndContext.canvas.width = Math.ceil(width);
    canvasAndContext.canvas.height = Math.ceil(height);
  }
  destroy(canvasAndContext) {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
  }
}

function reconstructPdfPageLines(items) {
  if (!Array.isArray(items) || !items.length) return '';
  const blocks = [];
  let currentLine = [];
  let lastY = null;
  let lastFontSize = 12;

  for (const item of items) {
    if (!('str' in item)) continue;
    const str = item.str;
    const x = item.transform?.[4] ?? 0;
    const y = item.transform?.[5] ?? 0;
    const fontSize = Math.max(8, Math.abs(item.transform?.[0] || item.height || 12));

    if (lastY !== null && Math.abs(y - lastY) > lastFontSize * 0.55) {
      const joined = currentLine.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim();
      if (joined) blocks.push(joined);
      if (Math.abs(y - lastY) > lastFontSize * 1.65) {
        blocks.push('');
      }
      currentLine = [];
    }

    currentLine.push({ x, str });
    lastY = y;
    lastFontSize = fontSize;

    if (item.hasEOL) {
      const joined = currentLine.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim();
      if (joined) blocks.push(joined);
      currentLine = [];
      lastY = null;
    }
  }

  if (currentLine.length) {
    const joined = currentLine.map((c) => c.str).join(' ').replace(/\s+/g, ' ').trim();
    if (joined) blocks.push(joined);
  }

  return blocks.join('\n');
}

async function runOcrOnPdf(pdfDoc, numPages) {
  const { createCanvas } = await import('@napi-rs/canvas');
  const { createWorker } = await import('tesseract.js');
  const engData = await import('@tesseract.js-data/eng');

  const langPath = engData.default?.langPath || engData.langPath;
  const worker = await createWorker('eng', 1, {
    langPath,
    gzip: true,
    cachePath: process.env.VERCEL
      ? path.join(os.tmpdir(), 'gov-orders-ocr-cache')
      : path.join(process.cwd(), 'storage', '.ocr-cache'),
  });

  const maxPages = Math.min(numPages, 12);
  const pageTexts = [];
  const confidences = [];

  try {
    for (let p = 1; p <= maxPages; p++) {
      const page = await pdfDoc.getPage(p);
      const viewport = page.getViewport({ scale: 2.0 });
      const factory = new NodeCanvasFactory(createCanvas);
      const { canvas, context } = factory.create(viewport.width, viewport.height);

      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({
        canvasContext: context,
        viewport,
        canvasFactory: factory,
      }).promise;

      const pngBuffer = canvas.toBuffer('image/png');
      const { data } = await worker.recognize(pngBuffer);
      if (data?.text) pageTexts.push(data.text);
      if (typeof data?.confidence === 'number') confidences.push(data.confidence);
      factory.destroy({ canvas, context });
    }
  } finally {
    await worker.terminate();
  }

  const combined = normalizeStructuredText(pageTexts.join('\n\n'));
  const avgConfidence = confidences.length
    ? Math.round(confidences.reduce((a, b) => a + b, 0) / confidences.length)
    : 0;

  return { text: combined, confidence: avgConfidence, pagesProcessed: maxPages };
}

export async function extractPdf(buffer) {
  let pdfDoc = null;
  try {
    const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const workerPath = path.join(process.cwd(), 'node_modules', 'pdfjs-dist', 'legacy', 'build', 'pdf.worker.mjs');
    if (pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
    }

    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      isEvalSupported: false,
      disableFontFace: true,
      verbosity: 0,
    });

    pdfDoc = await loadingTask.promise;
    const numPages = pdfDoc.numPages || 0;
    if (numPages === 0) {
      return {
        ok: false,
        method: 'pdf-text',
        isScanned: false,
        text: '',
        pageCount: 0,
        wordCount: 0,
        error: 'PDF contains zero pages.',
      };
    }

    const OPS = pdfjs.OPS || {};
    const imageOps = new Set(
      [OPS.paintImageXObject, OPS.paintInlineImageXObject, OPS.paintImageMaskXObject].filter(Boolean)
    );

    const pageTexts = [];
    let totalImageOps = 0;

    for (let i = 1; i <= numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const tc = await page.getTextContent();
      pageTexts.push(reconstructPdfPageLines(tc.items));

      try {
        const ops = await page.getOperatorList();
        for (const fn of ops.fnArray || []) {
          if (imageOps.has(fn)) totalImageOps += 1;
        }
      } catch {}
    }

    const extracted = normalizeStructuredText(pageTexts.join('\n\n'));
    const nonWsChars = extracted.replace(/\s+/g, '').length;
    const avgCharsPerPage = nonWsChars / numPages;

    const looksScanned = nonWsChars < 25 || (avgCharsPerPage < 40 && totalImageOps > 0);

    if (!looksScanned) {
      return {
        ok: true,
        method: 'pdf-text',
        isScanned: false,
        text: extracted,
        pageCount: numPages,
        wordCount: extracted.split(/\s+/).filter(Boolean).length,
        ocrConfidence: null,
        error: null,
      };
    }

    // Scanned PDF detected -> apply OCR
    try {
      const ocr = await runOcrOnPdf(pdfDoc, numPages);
      const ocrNonWs = ocr.text.replace(/\s+/g, '').length;

      if (ocrNonWs < 10 || (ocr.confidence < 20 && ocrNonWs < 30)) {
        return {
          ok: false,
          method: 'ocr',
          isScanned: true,
          text: ocr.text,
          pageCount: numPages,
          wordCount: ocr.text.split(/\s+/).filter(Boolean).length,
          ocrConfidence: ocr.confidence,
          error:
            'Scanned PDF detected, but OCR could not extract readable text. Review the preview and enter or correct text manually.',
        };
      }

      return {
        ok: true,
        method: 'ocr',
        isScanned: true,
        text: ocr.text,
        pageCount: numPages,
        wordCount: ocr.text.split(/\s+/).filter(Boolean).length,
        ocrConfidence: ocr.confidence,
        error: null,
      };
    } catch (ocrErr) {
      return {
        ok: false,
        method: 'ocr',
        isScanned: true,
        text: '',
        pageCount: numPages,
        wordCount: 0,
        ocrConfidence: 0,
        error: `Scanned PDF detected, but OCR failed: ${ocrErr?.message || 'OCR engine error'}.`,
      };
    }
  } catch (err) {
    return {
      ok: false,
      method: 'pdf-text',
      isScanned: false,
      text: '',
      pageCount: 0,
      wordCount: 0,
      ocrConfidence: null,
      error: `PDF parsing failed: ${err?.message || 'Corrupted or encrypted PDF'}`,
    };
  } finally {
    try {
      await pdfDoc?.destroy?.();
    } catch {}
  }
}

export async function processDocumentBuffer(buffer, ext) {
  if (ext === 'pdf') return extractPdf(buffer);
  if (ext === 'docx') return extractDocx(buffer);
  if (ext === 'txt' || ext === 'md') {
    const text = normalizeStructuredText(buffer.toString('utf8'));
    if (text.replace(/\s+/g, '').length < 3) {
      return {
        ok: false,
        method: 'text',
        isScanned: false,
        text: '',
        pageCount: 1,
        wordCount: 0,
        error: 'Text document is empty.',
      };
    }
    return {
      ok: true,
      method: 'text',
      isScanned: false,
      text,
      pageCount: 1,
      wordCount: text.split(/\s+/).filter(Boolean).length,
      error: null,
    };
  }
  return {
    ok: false,
    method: 'unknown',
    isScanned: false,
    text: '',
    pageCount: 0,
    wordCount: 0,
    error: `Unsupported extension "${ext}"`,
  };
}

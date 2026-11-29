import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';
import JSZip from 'jszip';

export const STORAGE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'gov-orders-storage', 'originals')
  : path.join(process.cwd(), 'storage', 'originals');
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md'];

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
};

export function sanitizeFilename(name) {
  const base = path.basename(String(name || 'document')).replace(/[^\w.\- ()]/g, '_');
  return base || 'document';
}

export function getExtension(filename) {
  const idx = String(filename || '').lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx + 1).toLowerCase().trim();
}

export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function findDuplicateBySha256(orders = [], sha256) {
  if (!sha256) return null;
  return orders.find((o) => o.file?.sha256 === sha256) || null;
}

export async function validateUploadedFile(buffer, originalName, declaredMime = '') {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { ok: false, status: 400, error: 'Uploaded file is empty.' };
  }

  if (buffer.length > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      status: 413,
      error: `File exceeds maximum allowed size of ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`,
    };
  }

  const ext = getExtension(originalName);
  if (!ALLOWED_EXTENSIONS.includes(ext)) {
    return {
      ok: false,
      status: 400,
      error: `Unsupported file type ".${ext || 'unknown'}". Allowed types: PDF, DOCX, TXT, MD.`,
    };
  }

  const mimeLower = String(declaredMime || '').toLowerCase();

  if (ext === 'pdf') {
    const headerSlice = buffer.subarray(0, 1024).toString('latin1');
    if (!headerSlice.includes('%PDF-')) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid PDF signature: file content does not match PDF format (%PDF- header missing).',
      };
    }
    if (mimeLower && mimeLower !== 'application/pdf' && mimeLower !== 'application/octet-stream') {
      return {
        ok: false,
        status: 400,
        error: `MIME type "${mimeLower}" does not match PDF file.`,
      };
    }
  } else if (ext === 'docx') {
    const isZipMagic =
      buffer.length >= 4 &&
      buffer[0] === 0x50 &&
      buffer[1] === 0x4b &&
      buffer[2] === 0x03 &&
      buffer[3] === 0x04;
    if (!isZipMagic) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid DOCX signature: file is not a valid OpenXML archive.',
      };
    }
    try {
      const zip = await JSZip.loadAsync(buffer);
      const hasDocXml = Boolean(zip.file('word/document.xml'));
      const hasContentTypes = Boolean(zip.file('[Content_Types].xml'));
      if (!hasDocXml || !hasContentTypes) {
        return {
          ok: false,
          status: 400,
          error: 'Invalid DOCX structure: missing required word/document.xml payload.',
        };
      }
    } catch {
      return {
        ok: false,
        status: 400,
        error: 'Corrupted DOCX archive: unable to verify OpenXML structure.',
      };
    }
  } else if (ext === 'txt' || ext === 'md') {
    if (buffer.includes(0x00)) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid text file: binary null bytes detected.',
      };
    }
    const head = buffer.subarray(0, 8).toString('latin1');
    if (head.startsWith('%PDF-') || head.startsWith('PK\x03\x04') || head.startsWith('MZ')) {
      return {
        ok: false,
        status: 400,
        error: 'File signature indicates binary content disguised as plain text.',
      };
    }
  }

  return {
    ok: true,
    ext,
    safeName: sanitizeFilename(originalName),
    mimeType: MIME_BY_EXT[ext] || 'application/octet-stream',
    size: buffer.length,
    sha256: computeSha256(buffer),
  };
}

/**
 * Permanently saves an original uploaded file outside public/ under an immutable UUID name.
 * Uses 'wx' exclusive create flag so existing files are never overwritten.
 */
export function saveOriginalImmutable(buffer, ext) {
  fs.mkdirSync(STORAGE_DIR, { recursive: true });
  const storedName = `${crypto.randomUUID()}.${ext}`;
  const fullPath = path.join(STORAGE_DIR, storedName);
  fs.writeFileSync(fullPath, buffer, { flag: 'wx' });
  return { storedName, fullPath };
}

export function readOriginalFile(storedName) {
  if (!storedName) return null;
  const safeBase = path.basename(String(storedName));
  if (!safeBase || safeBase !== storedName) return null;
  const fullPath = path.resolve(STORAGE_DIR, safeBase);
  if (!fullPath.startsWith(path.resolve(STORAGE_DIR))) return null;
  if (!fs.existsSync(fullPath)) return null;
  return fs.readFileSync(fullPath);
}

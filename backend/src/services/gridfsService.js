import path from 'path';
import crypto from 'crypto';
import { ObjectId } from 'mongodb';
import JSZip from 'jszip';
import { getGridFSBucket } from '../config/db.js';
import { getCollections } from '../models/collections.js';

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB
export const ALLOWED_EXTENSIONS = ['pdf', 'docx', 'txt', 'md'];

const MIME_BY_EXT = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain; charset=utf-8',
  md: 'text/markdown; charset=utf-8',
};

export function sanitizeFilename(name) {
  const base = path
    .basename(String(name || 'document'))
    .replace(/\.\.+/g, '.')
    .replace(/[\r\n"\\/;`]/g, '_')
    .replace(/[^\w.\- ()]/g, '_');
  const trimmed = base.replace(/^\.+/, '') || 'document';
  return trimmed.slice(0, 180);
}

export function getExtension(filename) {
  const idx = String(filename || '').lastIndexOf('.');
  if (idx === -1) return '';
  return filename.slice(idx + 1).toLowerCase().trim();
}

export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export async function findDuplicateBySha256(sha256) {
  if (!sha256) return null;
  const { orders } = await getCollections();
  return orders.findOne({ 'file.sha256': sha256 });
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
    const headerSlice = buffer.subarray(0, 64).toString('latin1').replace(/^\uFEFF/, '').trimStart();
    if (!headerSlice.startsWith('%PDF-')) {
      return {
        ok: false,
        status: 400,
        error: 'Invalid PDF signature: file must begin with a %PDF- header (polyglot/spoofed files rejected).',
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
      const entryNames = Object.keys(zip.files);
      const unsafeEntry = entryNames.find(
        (n) =>
          n.includes('..') ||
          n.startsWith('/') ||
          n.startsWith('\\') ||
          /\.(exe|bat|cmd|ps1|vbs|js|sh|dll)$/i.test(n) ||
          /vbaproject\.bin$/i.test(n)
      );
      if (unsafeEntry) {
        return {
          ok: false,
          status: 400,
          error: 'Rejected DOCX archive: unsafe embedded script or path traversal entry detected.',
        };
      }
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
    const head = buffer.subarray(0, 16).toString('latin1');
    if (head.startsWith('%PDF-') || head.startsWith('PK\x03\x04') || head.startsWith('MZ') || head.startsWith('\x7fELF')) {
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
 * Persists an uploaded original file permanently in MongoDB GridFS (`uploads` bucket)
 * under an immutable UUID filename so binary files survive across stateless Vercel lambdas.
 */
export async function saveOriginalToGridFS(buffer, meta) {
  const bucket = await getGridFSBucket();
  const storedName = `${crypto.randomUUID()}.${meta.ext}`;

  return new Promise((resolve, reject) => {
    const uploadStream = bucket.openUploadStream(storedName, {
      contentType: meta.mimeType,
      metadata: {
        originalName: meta.originalName,
        ext: meta.ext,
        mimeType: meta.mimeType,
        size: buffer.length,
        sha256: meta.sha256,
        uploadedById: meta.uploadedById || null,
        uploadedAt: new Date().toISOString(),
      },
    });

    uploadStream.on('error', reject);
    uploadStream.on('finish', () => {
      resolve({
        gridfsId: uploadStream.id.toString(),
        bucket: 'uploads',
        storedName,
      });
    });

    uploadStream.end(buffer);
  });
}

async function resolveGridFSFileId(fileMeta) {
  if (!fileMeta) return null;
  if (fileMeta.gridfsId && ObjectId.isValid(fileMeta.gridfsId)) {
    return new ObjectId(fileMeta.gridfsId);
  }
  if (fileMeta.storedName) {
    const bucket = await getGridFSBucket();
    const docs = await bucket.find({ filename: fileMeta.storedName }).limit(1).toArray();
    return docs[0]?._id || null;
  }
  return null;
}

export async function readOriginalFromGridFS(fileMeta) {
  const fileId = await resolveGridFSFileId(fileMeta);
  if (!fileId) return null;

  const bucket = await getGridFSBucket();
  return new Promise((resolve, reject) => {
    const chunks = [];
    const downloadStream = bucket.openDownloadStream(fileId);
    downloadStream.on('data', (chunk) => chunks.push(chunk));
    downloadStream.on('error', (err) => {
      if (err?.code === 'ENOENT' || /FileNotFound/i.test(err?.message || '')) {
        resolve(null);
      } else {
        reject(err);
      }
    });
    downloadStream.on('end', () => resolve(Buffer.concat(chunks)));
  });
}

export async function streamOriginalFromGridFS(fileMeta, res, { disposition, safeName, cacheControl }) {
  const fileId = await resolveGridFSFileId(fileMeta);
  if (!fileId) return false;

  const bucket = await getGridFSBucket();
  const docs = await bucket.find({ _id: fileId }).limit(1).toArray();
  const gridDoc = docs[0];
  if (!gridDoc) return false;

  const cleanName = sanitizeFilename(safeName || fileMeta.originalName);
  const safeDisp = fileMeta.ext === 'pdf' && disposition === 'inline' ? 'inline' : 'attachment';

  res.status(200);
  res.setHeader('Content-Type', fileMeta.mimeType || gridDoc.contentType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `${safeDisp}; filename="${cleanName}"`);
  res.setHeader('Content-Length', String(gridDoc.length));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('Cache-Control', cacheControl);

  await new Promise((resolve, reject) => {
    const downloadStream = bucket.openDownloadStream(fileId);
    downloadStream.on('error', reject);
    downloadStream.on('end', resolve);
    downloadStream.pipe(res);
  });

  return true;
}

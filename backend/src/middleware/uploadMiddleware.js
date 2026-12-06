import Busboy from 'busboy';
import { MAX_FILE_SIZE_BYTES } from '../services/gridfsService.js';
import { buildErrorBody } from '../utils/apiResponse.js';

export function uploadSingleDocument(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (!contentType.toLowerCase().includes('multipart/form-data')) {
    return res
      .status(400)
      .json(buildErrorBody(req.requestId || 'unknown', 'INVALID_CONTENT_TYPE', 'Invalid multipart/form-data upload.'));
  }

  let finished = false;
  let bbFinished = false;
  let pendingFiles = 0;
  let fileTooLarge = false;
  const fields = {};
  let uploadedFile = null;

  const tryFinish = (err) => {
    if (finished) return;
    if (err || fileTooLarge) {
      finished = true;
      if (fileTooLarge) {
        return res
          .status(413)
          .json(
            buildErrorBody(
              req.requestId || 'unknown',
              'FILE_TOO_LARGE',
              `File exceeds maximum allowed size of ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB.`
            )
          );
      }
      return res
        .status(400)
        .json(buildErrorBody(req.requestId || 'unknown', 'INVALID_UPLOAD', err.message || 'Invalid multipart/form-data upload.'));
    }
    if (bbFinished && pendingFiles === 0) {
      finished = true;
      req.body = fields;
      req.file = uploadedFile;
      return next();
    }
  };

  let bb;
  try {
    bb = Busboy({
      headers: req.headers,
      limits: {
        files: 1,
        fileSize: MAX_FILE_SIZE_BYTES,
      },
    });
  } catch (err) {
    return res.status(400).json({ error: err.message || 'Invalid multipart/form-data upload.' });
  }

  bb.on('field', (name, val) => {
    if (Object.prototype.hasOwnProperty.call(fields, name)) {
      if (Array.isArray(fields[name])) fields[name].push(val);
      else fields[name] = [fields[name], val];
    } else {
      fields[name] = val;
    }
  });

  bb.on('file', (fieldname, stream, info) => {
    if (fieldname !== 'file' || uploadedFile) {
      stream.resume();
      return;
    }
    pendingFiles += 1;
    const chunks = [];
    let total = 0;

    stream.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_FILE_SIZE_BYTES) {
        fileTooLarge = true;
        stream.resume();
        return;
      }
      chunks.push(chunk);
    });

    stream.on('limit', () => {
      fileTooLarge = true;
    });

    stream.on('end', () => {
      pendingFiles = Math.max(0, pendingFiles - 1);
      if (!fileTooLarge) {
        uploadedFile = {
          fieldname,
          originalname: info?.filename || 'document',
          encoding: info?.encoding || '7bit',
          mimetype: info?.mimeType || 'application/octet-stream',
          buffer: Buffer.concat(chunks),
          size: total,
        };
      }
      tryFinish();
    });
  });

  bb.on('error', (err) => tryFinish(err));
  bb.on('finish', () => {
    bbFinished = true;
    tryFinish();
  });
  req.pipe(bb);
}

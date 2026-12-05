import { DatabaseConfigError } from '../config/db.js';

export function notFoundHandler(_req, res) {
  res.status(404).json({ error: 'API endpoint not found.' });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof DatabaseConfigError) {
    return res.status(503).json({ error: err.message });
  }
  if (err?.status && err.status >= 400 && err.status < 600) {
    return res.status(err.status).json({ error: err.message || 'Request failed.' });
  }
  console.error('[API Error]', err);
  res.status(500).json({ error: err?.message || 'Internal server error.' });
}

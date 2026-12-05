import { getCollections } from '../models/collections.js';
import { sanitizeFilename, streamOriginalFromGridFS } from '../services/gridfsService.js';

export async function listPublishedOrders(req, res) {
  const st = req.query?.state ? String(req.query.state) : '';
  const q = String(req.query?.q || '').toLowerCase();

  const { orders } = await getCollections();
  const filter = { status: 'published' };
  if (st) filter.states = st;

  const docs = await orders.find(filter).sort({ publishedAt: -1 }).toArray();

  const list = docs
    .map((o) => ({
      id: o.id,
      number: o.number,
      description: o.description || '',
      department: o.department,
      category: o.category,
      issueDate: o.issueDate || '',
      effectiveDate: o.effectiveDate || '',
      sourceLanguage: o.sourceLanguage || 'en',
      states: o.states,
      publishedAt: o.publishedAt,
      file: o.file
        ? {
            originalName: o.file.originalName,
            ext: o.file.ext,
            size: o.file.size,
            pageCount: o.file.pageCount,
          }
        : null,
      versions: {
        [o.sourceLanguage || 'en']: { title: o.title, text: o.content },
        ...Object.fromEntries(
          Object.entries(o.translations || {})
            .filter(([, t]) => t.status === 'approved')
            .map(([k, t]) => [k, { title: t.title, text: t.text }])
        ),
      },
    }))
    .filter(
      (o) =>
        !q ||
        o.number.toLowerCase().includes(q) ||
        o.description.toLowerCase().includes(q) ||
        Object.values(o.versions).some((v) => (v.title + v.text).toLowerCase().includes(q))
    );

  res.json(list);
}

export async function getPublishedOrderFile(req, res) {
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: req.params.id, status: 'published' });

  if (!order || (!order.file?.gridfsId && !order.file?.storedName)) {
    return res.status(404).json({ error: 'Published document file not found.' });
  }

  const disposition = req.query?.disposition === 'inline' ? 'inline' : 'attachment';
  const safeName = sanitizeFilename(order.file.originalName);

  const found = await streamOriginalFromGridFS(order.file, res, {
    disposition,
    safeName,
    cacheControl: 'public, max-age=60',
  });

  if (!found && !res.headersSent) {
    return res.status(404).json({ error: 'Document file unavailable in GridFS storage.' });
  }
}

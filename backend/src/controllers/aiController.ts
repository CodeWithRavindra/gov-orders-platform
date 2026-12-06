import type { Request, Response } from 'express';
import { getCollections } from '../models/collections.js';
import { ensureAtlasVectorSearchIndex } from '../services/embeddingService.js';
import {
  askRagAssistant,
  getAiHistory,
  getRagDiagnostics,
  indexOrderChunks,
  submitAiFeedback,
  summarizePublishedOrder,
} from '../services/ragService.js';
import { ROLES } from '../services/rbacService.js';

export async function askAiHandler(req: Request, res: Response) {
  const body = (req.validated?.body || req.body || {}) as {
    question: string;
    language?: string;
    orderId?: string;
    state?: string;
    category?: string;
    provider?: 'claude' | 'gemini' | 'auto' | 'extractive';
  };

  const result = await askRagAssistant({
    user: req.user!,
    question: body.question,
    language: body.language,
    orderId: body.orderId,
    state: body.state,
    category: body.category,
    preferredProvider: body.provider,
  });

  return res.json(result);
}

export async function summarizeAiHandler(req: Request, res: Response) {
  const body = (req.validated?.body || req.body || {}) as {
    orderId: string;
    language?: string;
    provider?: 'claude' | 'gemini' | 'auto' | 'extractive';
  };

  const result = await summarizePublishedOrder({
    user: req.user!,
    orderId: body.orderId,
    language: body.language,
    preferredProvider: body.provider,
  });

  return res.json(result);
}

export async function getAiHistoryHandler(req: Request, res: Response) {
  const query = (req.validated?.query || req.query || {}) as {
    page?: number;
    limit?: number;
    orderId?: string;
  };

  const out = await getAiHistory({
    user: req.user!,
    page: Number(query.page) || 1,
    limit: Number(query.limit) || 20,
    orderId: query.orderId,
  });

  return res.json(out);
}

export async function submitAiFeedbackHandler(req: Request, res: Response) {
  const body = (req.validated?.body || req.body || {}) as {
    interactionId: string;
    helpful: boolean;
    rating?: number;
    comment?: string;
  };

  const out = await submitAiFeedback({
    user: req.user!,
    interactionId: body.interactionId,
    helpful: body.helpful,
    rating: body.rating,
    comment: body.comment,
  });

  return res.json(out);
}

export async function getAiDiagnosticsHandler(req: Request, res: Response) {
  if (req.user?.role !== ROLES.SUPER_ADMIN) {
    return res.status(403).json({ error: 'Forbidden: Super Admin privileges required for RAG diagnostics.' });
  }
  const diagnostics = await getRagDiagnostics();
  return res.json(diagnostics);
}

export async function reindexPublishedAiHandler(req: Request, res: Response) {
  if (req.user?.role !== ROLES.SUPER_ADMIN) {
    return res.status(403).json({ error: 'Forbidden: Super Admin privileges required to reindex corpus.' });
  }
  const { orders } = await getCollections();
  const published = await orders.find({ status: 'published' }).toArray();
  let totalChunks = 0;
  for (const order of published) {
    const out = await indexOrderChunks(order, order.processingVersion || 1);
    totalChunks += Number(out.indexedCount || 0);
  }
  const vectorIndex = await ensureAtlasVectorSearchIndex();
  return res.json({
    reindexedOrders: published.length,
    totalChunks,
    vectorIndex,
  });
}

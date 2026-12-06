import type { Request, Response } from 'express';
import { getCollections } from '../models/collections.js';
import {
  cancelJobById,
  enqueueDocumentProcessingJob,
  listAuthorizedJobs,
  retryJobById,
} from '../queues/queueManager.js';
import { canAccessOrder, hasAnyPermission, PERMISSIONS, ROLES } from '../services/rbacService.js';

export async function listJobsHandler(req: Request, res: Response) {
  const q = (req.validated?.query || req.query || {}) as {
    orderId?: string;
    queue?: string;
    status?: string;
    page?: number;
    limit?: number;
  };
  const out = await listAuthorizedJobs(req.user!, q);
  if (out.status !== 200) {
    return res.status(out.status).json({ error: out.error });
  }
  return res.json({
    items: out.items,
    total: out.total,
    page: out.page,
    limit: out.limit,
    totalPages: out.totalPages,
  });
}

export async function startDocumentProcessingHandler(req: Request, res: Response) {
  if (!hasAnyPermission(req.user!, [PERMISSIONS.ORDERS_CREATE, PERMISSIONS.ORDERS_METADATA_UPDATE])) {
    return res.status(403).json({ error: 'Forbidden: Missing permission to process documents.' });
  }

  const body = (req.validated?.body || req.body || {}) as {
    orderId: string;
    force?: boolean;
    autoTranslate?: boolean;
    provider?: 'Claude' | 'MyMemory' | null;
  };
  const { orders } = await getCollections();
  const order = await orders.findOne({ id: body.orderId });
  if (!order) return res.status(404).json({ error: 'Order not found.' });
  if (!canAccessOrder(req.user!, order)) return res.status(403).json({ error: 'Forbidden' });
  if (order.status === 'published') {
    return res.status(400).json({ error: 'Unpublish order before reprocessing document.' });
  }
  if (!order.file?.gridfsId && !order.file?.storedName) {
    return res.status(400).json({ error: 'No stored GridFS document attached to process.' });
  }

  const nextVersion = Number(order.processingVersion || 1) + (body.force ? 1 : 0);
  if (body.force) {
    await orders.updateOne(
      { id: order.id },
      { $set: { processingVersion: nextVersion, processingStatus: 'queued' } }
    );
  }

  const job = await enqueueDocumentProcessingJob({
    orderId: order.id,
    orderNumber: order.number,
    processingVersion: nextVersion,
    force: Boolean(body.force),
    autoTranslate: body.autoTranslate !== false,
    preferredProvider: body.provider || null,
    actor: req.user!,
  });

  return res.status(202).json({ jobId: job.id, job });
}

export async function getJobStatusHandler(req: Request, res: Response) {
  if (req.user?.role === ROLES.CITIZEN) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const jobId = String(req.params.jobId);
  const { jobs, orders, translationJobs } = await getCollections();
  const job = (await jobs.findOne({ id: jobId })) || (await translationJobs.findOne({ id: jobId }));
  if (!job) return res.status(404).json({ error: 'Job not found.' });

  const order = await orders.findOne({ id: job.orderId });
  if (!order || !canAccessOrder(req.user!, order)) {
    return res.status(403).json({ error: 'Forbidden: You do not have access to this job.' });
  }

  return res.json({ job });
}

export async function getJobProgressHandler(req: Request, res: Response) {
  if (req.user?.role === ROLES.CITIZEN) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  const jobId = String(req.params.jobId);
  const { jobs, orders, translationJobs } = await getCollections();
  const job = (await jobs.findOne({ id: jobId })) || (await translationJobs.findOne({ id: jobId }));
  if (!job) return res.status(404).json({ error: 'Job not found.' });

  const order = await orders.findOne(
    { id: job.orderId },
    {
      projection: {
        id: 1,
        number: 1,
        department: 1,
        createdBy: 1,
        createdById: 1,
        assignedReviewerId: 1,
        status: 1,
        processingStatus: 1,
        processingError: 1,
        lastJobId: 1,
        lastProcessingJobId: 1,
      },
    }
  );
  if (!order || !canAccessOrder(req.user!, order)) {
    return res.status(403).json({ error: 'Forbidden' });
  }

  // Also grab latest linked translation job if this was a document-processing job
  const linkedTranslationJob =
    job.queue === 'document-processing' && order.lastJobId
      ? await jobs.findOne({ id: order.lastJobId })
      : null;

  return res.json({
    jobId: job.id,
    orderId: job.orderId,
    orderNumber: job.orderNumber,
    queue: job.queue || 'translation',
    status: job.status,
    stage: job.stage || (job.status === 'completed' ? 'reviewer_pending' : job.status),
    progress: job.progress || { percent: 0 },
    error: job.error || null,
    orderStatus: order.status,
    processingStatus: order.processingStatus,
    linkedTranslationJob: linkedTranslationJob
      ? {
          id: linkedTranslationJob.id,
          status: linkedTranslationJob.status,
          stage: linkedTranslationJob.stage,
          progress: linkedTranslationJob.progress,
          error: linkedTranslationJob.error,
        }
      : null,
    updatedAt: job.updatedAt,
  });
}

export async function retryJobHandler(req: Request, res: Response) {
  const out = await retryJobById(String(req.params.jobId), req.user!);
  if (out.status >= 400) return res.status(out.status).json({ error: out.error });
  return res.status(202).json({ job: out.job });
}

export async function cancelJobHandler(req: Request, res: Response) {
  const out = await cancelJobById(String(req.params.jobId), req.user!);
  if (out.status >= 400) return res.status(out.status).json({ error: out.error });
  return res.status(200).json({ job: out.job });
}

export async function listStaffNotificationsHandler(req: Request, res: Response) {
  if (req.user?.role === ROLES.CITIZEN) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  const { notifications } = await getCollections();
  const items = await notifications
    .find({ recipientId: req.user!.id })
    .sort({ createdAt: -1 })
    .limit(40)
    .toArray();
  return res.json({ items });
}

import type { Filter } from 'mongodb';
import { escapeRegex } from '../config/constants.js';
import { getCollections } from '../models/collections.js';

export interface AuditQueryOptions {
  action?: string;
  actor?: string;
  from?: string;
  to?: string;
  limit?: number;
}

export async function findAuditLogs(options: AuditQueryOptions = {}) {
  const { auditLogs } = await getCollections();
  const filter: Filter<Record<string, unknown>> = {};

  if (options.action && options.action !== 'all') {
    filter.action = new RegExp(escapeRegex(options.action), 'i');
  }
  if (options.actor) {
    filter.actorEmail = new RegExp(escapeRegex(options.actor), 'i');
  }
  if (options.from || options.to) {
    const range: Record<string, string> = {};
    if (options.from) range.$gte = options.from;
    if (options.to) range.$lte = `${options.to}T23:59:59.999Z`;
    filter.at = range;
  }

  const limit = Math.min(500, Math.max(1, options.limit || 150));
  return auditLogs.find(filter).sort({ at: -1 }).limit(limit).toArray();
}

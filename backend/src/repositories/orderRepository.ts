import type { Filter, Sort } from 'mongodb';
import { escapeRegex } from '../config/constants.js';
import { getCollections } from '../models/collections.js';
import { PERMISSIONS, ROLES, hasPermission, normalizeRole } from '../services/rbacService.js';
import type { AuthUser, OrderQueryFilters, PaginatedResult } from '../types/domain.js';

export function buildOrderScopeFilter(user: AuthUser | null | undefined): Filter<Record<string, unknown>> {
  if (!user || user.active === false) return { id: '__forbidden__' };
  const role = normalizeRole(user.role);

  if (role === ROLES.SUPER_ADMIN || hasPermission(user, PERMISSIONS.ORDERS_READ_ALL)) {
    return {};
  }
  if (role === ROLES.GOVERNMENT_OFFICIAL) {
    const clauses: Record<string, unknown>[] = [{ createdById: user.id }];
    if (user.dept) clauses.push({ department: user.dept });
    return { $or: clauses };
  }
  if (role === ROLES.TRANSLATION_REVIEWER) {
    return { assignedReviewerId: user.id };
  }
  return { id: '__forbidden__' };
}

function buildSortSpec(sortBy: OrderQueryFilters['sortBy'], sortDir: OrderQueryFilters['sortDir']): Sort {
  const dir = sortDir === 'asc' ? 1 : -1;
  const fieldMap: Record<OrderQueryFilters['sortBy'], string> = {
    createdAt: 'createdAt',
    publishedAt: 'publishedAt',
    effectiveDate: 'effectiveDate',
    number: 'number',
    title: 'title',
    status: 'status',
  };
  return { [fieldMap[sortBy] || 'createdAt']: dir, createdAt: -1 };
}

export async function findOrdersPaginated(
  user: AuthUser,
  options: OrderQueryFilters
): Promise<PaginatedResult<Record<string, unknown>>> {
  const { orders } = await getCollections();
  const scopeFilter = buildOrderScopeFilter(user);
  const andFilters: Filter<Record<string, unknown>>[] = [];

  if (Object.keys(scopeFilter).length > 0) {
    andFilters.push(scopeFilter);
  }
  if (options.status && options.status !== 'all') {
    andFilters.push({ status: options.status });
  }
  if (options.category && options.category !== 'All' && options.category !== 'all') {
    andFilters.push({ category: options.category });
  }
  if (options.state && options.state !== 'ALL' && options.state !== 'all') {
    andFilters.push({ states: options.state });
  }
  if (options.department && options.department !== 'All' && options.department !== 'all') {
    andFilters.push({ department: options.department });
  }
  if (options.assignedReviewerId) {
    andFilters.push({ assignedReviewerId: options.assignedReviewerId });
  }
  if (options.q?.trim()) {
    const rx = new RegExp(escapeRegex(options.q.trim()), 'i');
    andFilters.push({
      $or: [{ number: rx }, { title: rx }, { department: rx }, { description: rx }],
    });
  }

  const finalFilter: Filter<Record<string, unknown>> =
    andFilters.length > 1 ? { $and: andFilters } : andFilters[0] || {};

  const page = Math.max(1, options.page || 1);
  const limit = Math.min(100, Math.max(1, options.limit || 20));
  const sortSpec = buildSortSpec(options.sortBy || 'createdAt', options.sortDir || 'desc');

  const [total, items] = await Promise.all([
    orders.countDocuments(finalFilter),
    orders
      .find(finalFilter)
      .sort(sortSpec)
      .skip((page - 1) * limit)
      .limit(limit)
      .toArray(),
  ]);

  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    items: items as Record<string, unknown>[],
    meta: {
      total,
      page: Math.min(page, totalPages),
      limit,
      totalPages,
      sortBy: options.sortBy,
      sortDir: options.sortDir,
    },
  };
}

export async function findAllScopedOrders(
  user: AuthUser,
  options: Omit<OrderQueryFilters, 'page' | 'limit'>
): Promise<Record<string, unknown>[]> {
  const { orders } = await getCollections();
  const scopeFilter = buildOrderScopeFilter(user);
  const andFilters: Filter<Record<string, unknown>>[] = [];

  if (Object.keys(scopeFilter).length > 0) andFilters.push(scopeFilter);
  if (options.status && options.status !== 'all') andFilters.push({ status: options.status });
  if (options.category && options.category !== 'All' && options.category !== 'all') {
    andFilters.push({ category: options.category });
  }
  if (options.state && options.state !== 'ALL' && options.state !== 'all') {
    andFilters.push({ states: options.state });
  }
  if (options.department && options.department !== 'All' && options.department !== 'all') {
    andFilters.push({ department: options.department });
  }
  if (options.assignedReviewerId) {
    andFilters.push({ assignedReviewerId: options.assignedReviewerId });
  }
  if (options.q?.trim()) {
    const rx = new RegExp(escapeRegex(options.q.trim()), 'i');
    andFilters.push({
      $or: [{ number: rx }, { title: rx }, { department: rx }, { description: rx }],
    });
  }

  const finalFilter: Filter<Record<string, unknown>> =
    andFilters.length > 1 ? { $and: andFilters } : andFilters[0] || {};
  const sortSpec = buildSortSpec(options.sortBy || 'createdAt', options.sortDir || 'desc');
  return (await orders.find(finalFilter).sort(sortSpec).toArray()) as Record<string, unknown>[];
}

export async function findOrderById(id: string) {
  const { orders } = await getCollections();
  return orders.findOne({ id });
}

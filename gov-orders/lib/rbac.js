export const ROLES = {
  SUPER_ADMIN: 'SUPER_ADMIN',
  GOVERNMENT_OFFICIAL: 'GOVERNMENT_OFFICIAL',
  TRANSLATION_REVIEWER: 'TRANSLATION_REVIEWER',
  CITIZEN: 'CITIZEN',
};

export const VALID_ROLES = Object.values(ROLES);

export const PERMISSIONS = {
  PUBLIC_READ: 'public:read',
  ORDERS_READ_ALL: 'orders:read_all',
  ORDERS_READ_DEPT: 'orders:read_dept',
  ORDERS_READ_ASSIGNED: 'orders:read_assigned',
  ORDERS_CREATE: 'orders:create',
  ORDERS_METADATA_UPDATE: 'orders:metadata_update',
  ORDERS_TRANSLATE: 'orders:translate',
  ORDERS_REQUEST_PUBLICATION: 'orders:request_publication',
  TRANSLATIONS_EDIT: 'translations:edit',
  TRANSLATIONS_APPROVE: 'translations:approve',
  TRANSLATIONS_REJECT: 'translations:reject',
  ORDERS_PUBLISH: 'orders:publish',
  ORDERS_UNPUBLISH: 'orders:unpublish',
  REVIEWER_ASSIGN: 'orders:assign_reviewer',
  USERS_MANAGE: 'users:manage',
  SETTINGS_MANAGE: 'settings:manage',
};

export const ROLE_PERMISSIONS = {
  [ROLES.SUPER_ADMIN]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.ORDERS_READ_ALL,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_METADATA_UPDATE,
    PERMISSIONS.ORDERS_TRANSLATE,
    PERMISSIONS.ORDERS_REQUEST_PUBLICATION,
    PERMISSIONS.TRANSLATIONS_EDIT,
    PERMISSIONS.TRANSLATIONS_APPROVE,
    PERMISSIONS.TRANSLATIONS_REJECT,
    PERMISSIONS.ORDERS_PUBLISH,
    PERMISSIONS.ORDERS_UNPUBLISH,
    PERMISSIONS.REVIEWER_ASSIGN,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.SETTINGS_MANAGE,
  ],
  [ROLES.GOVERNMENT_OFFICIAL]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.ORDERS_READ_DEPT,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.ORDERS_METADATA_UPDATE,
    PERMISSIONS.ORDERS_TRANSLATE,
    PERMISSIONS.ORDERS_REQUEST_PUBLICATION,
  ],
  [ROLES.TRANSLATION_REVIEWER]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.ORDERS_READ_ASSIGNED,
    PERMISSIONS.ORDERS_TRANSLATE,
    PERMISSIONS.TRANSLATIONS_EDIT,
    PERMISSIONS.TRANSLATIONS_APPROVE,
    PERMISSIONS.TRANSLATIONS_REJECT,
  ],
  [ROLES.CITIZEN]: [
    PERMISSIONS.PUBLIC_READ,
  ],
};

const LEGACY_ROLE_MAP = {
  admin: ROLES.SUPER_ADMIN,
  super_admin: ROLES.SUPER_ADMIN,
  official: ROLES.GOVERNMENT_OFFICIAL,
  government_official: ROLES.GOVERNMENT_OFFICIAL,
  reviewer: ROLES.TRANSLATION_REVIEWER,
  translation_reviewer: ROLES.TRANSLATION_REVIEWER,
  citizen: ROLES.CITIZEN,
};

export function normalizeRole(role) {
  if (!role) return ROLES.CITIZEN;
  const key = String(role).trim().toLowerCase();
  return LEGACY_ROLE_MAP[key] || (VALID_ROLES.includes(role) ? role : ROLES.CITIZEN);
}

export function getUserPermissions(user) {
  if (!user || user.active === false) return [];
  const role = normalizeRole(user.role);
  const base = ROLE_PERMISSIONS[role] || [];
  const extra = Array.isArray(user.extraPermissions) ? user.extraPermissions : [];
  return Array.from(new Set([...base, ...extra]));
}

export function hasPermission(user, permission) {
  return getUserPermissions(user).includes(permission);
}

export function hasAnyPermission(user, permissions = []) {
  const userPerms = getUserPermissions(user);
  return permissions.some((p) => userPerms.includes(p));
}

/**
 * Prevents IDOR by verifying whether the authenticated user has access
 * to a specific order document based on role, department ownership, or reviewer assignment.
 */
export function canAccessOrder(user, order) {
  if (!user || !order || user.active === false) return false;
  const role = normalizeRole(user.role);

  if (role === ROLES.SUPER_ADMIN || hasPermission(user, PERMISSIONS.ORDERS_READ_ALL)) {
    return true;
  }

  if (role === ROLES.GOVERNMENT_OFFICIAL) {
    return (
      order.createdById === user.id ||
      (Boolean(user.dept) && order.department === user.dept) ||
      order.createdBy === user.name
    );
  }

  if (role === ROLES.TRANSLATION_REVIEWER) {
    return order.assignedReviewerId === user.id;
  }

  // CITIZEN can only access published public documents via /api/public
  return false;
}

/**
 * Enforces publishing authorization and separation of duties:
 * A reviewer cannot publish their own edited/reviewed translation unless
 * explicitly granted a separate ORDERS_PUBLISH permission on their user account.
 */
export function evaluatePublishPermission(user, order) {
  if (!user || user.active === false) {
    return { allowed: false, reason: 'Authentication required.' };
  }

  const hasExplicitPublish =
    Array.isArray(user.extraPermissions) && user.extraPermissions.includes(PERMISSIONS.ORDERS_PUBLISH);

  if (!hasPermission(user, PERMISSIONS.ORDERS_PUBLISH)) {
    return {
      allowed: false,
      reason: 'Publishing denied: your role lacks the ORDERS_PUBLISH permission.',
    };
  }

  const translations = Object.values(order?.translations || {});
  const touchedByUser = translations.some(
    (t) =>
      t.editedById === user.id ||
      t.reviewedById === user.id ||
      (t.editedBy && t.editedBy === user.name) ||
      (t.reviewedBy && t.reviewedBy === user.name)
  );

  if (touchedByUser && !hasExplicitPublish) {
    return {
      allowed: false,
      reason:
        'Conflict of interest: a user cannot publish an order containing translations they authored or edited without an explicit separate publishing permission.',
    };
  }

  return { allowed: true };
}

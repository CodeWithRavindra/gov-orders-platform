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
  DOCUMENTS_UPLOAD: 'documents:upload',
  ORDERS_METADATA_UPDATE: 'orders:metadata_update',
  ORDERS_TRANSLATE: 'orders:translate',
  ORDERS_REQUEST_PUBLICATION: 'orders:request_publication',
  TRANSLATIONS_EDIT: 'translations:edit',
  TRANSLATIONS_APPROVE: 'translations:approve',
  TRANSLATIONS_REJECT: 'translations:reject',
  ORDERS_PUBLISH: 'orders:publish',
  ORDERS_UNPUBLISH: 'orders:unpublish',
  ORDERS_AMEND: 'orders:amend',
  ORDERS_SUPERSEDE: 'orders:supersede',
  ORDERS_WITHDRAW: 'orders:withdraw',
  REVIEWER_ASSIGN: 'orders:assign_reviewer',
  JOBS_READ: 'jobs:read',
  JOBS_MANAGE: 'jobs:manage',
  GLOSSARY_READ: 'glossary:read',
  TRANSLATION_MEMORY_READ: 'tm:read',
  ANALYTICS_READ: 'analytics:read',
  SETTINGS_READ: 'settings:read',
  USERS_MANAGE: 'users:manage',
  SETTINGS_MANAGE: 'settings:manage',
  AUDIT_READ: 'audit:read',
  AI_ASK: 'ai:ask',
  AI_DIAGNOSTICS: 'ai:diagnostics',
  CITIZEN_PREFS: 'citizen:prefs',
};

export const ROLE_PERMISSIONS = {
  [ROLES.SUPER_ADMIN]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.ORDERS_READ_ALL,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.DOCUMENTS_UPLOAD,
    PERMISSIONS.ORDERS_METADATA_UPDATE,
    PERMISSIONS.ORDERS_TRANSLATE,
    PERMISSIONS.ORDERS_REQUEST_PUBLICATION,
    PERMISSIONS.TRANSLATIONS_EDIT,
    PERMISSIONS.TRANSLATIONS_APPROVE,
    PERMISSIONS.TRANSLATIONS_REJECT,
    PERMISSIONS.ORDERS_PUBLISH,
    PERMISSIONS.ORDERS_UNPUBLISH,
    PERMISSIONS.ORDERS_AMEND,
    PERMISSIONS.ORDERS_SUPERSEDE,
    PERMISSIONS.ORDERS_WITHDRAW,
    PERMISSIONS.REVIEWER_ASSIGN,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_MANAGE,
    PERMISSIONS.GLOSSARY_READ,
    PERMISSIONS.TRANSLATION_MEMORY_READ,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.USERS_MANAGE,
    PERMISSIONS.SETTINGS_MANAGE,
    PERMISSIONS.AUDIT_READ,
    PERMISSIONS.AI_ASK,
    PERMISSIONS.AI_DIAGNOSTICS,
    PERMISSIONS.CITIZEN_PREFS,
  ],
  [ROLES.GOVERNMENT_OFFICIAL]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.ORDERS_READ_DEPT,
    PERMISSIONS.ORDERS_CREATE,
    PERMISSIONS.DOCUMENTS_UPLOAD,
    PERMISSIONS.ORDERS_METADATA_UPDATE,
    PERMISSIONS.ORDERS_TRANSLATE,
    PERMISSIONS.ORDERS_REQUEST_PUBLICATION,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_MANAGE,
    PERMISSIONS.GLOSSARY_READ,
    PERMISSIONS.TRANSLATION_MEMORY_READ,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.AI_ASK,
    PERMISSIONS.CITIZEN_PREFS,
  ],
  [ROLES.TRANSLATION_REVIEWER]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.ORDERS_READ_ASSIGNED,
    PERMISSIONS.ORDERS_TRANSLATE,
    PERMISSIONS.TRANSLATIONS_EDIT,
    PERMISSIONS.TRANSLATIONS_APPROVE,
    PERMISSIONS.TRANSLATIONS_REJECT,
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.GLOSSARY_READ,
    PERMISSIONS.TRANSLATION_MEMORY_READ,
    PERMISSIONS.ANALYTICS_READ,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.AI_ASK,
    PERMISSIONS.CITIZEN_PREFS,
  ],
  [ROLES.CITIZEN]: [
    PERMISSIONS.PUBLIC_READ,
    PERMISSIONS.AI_ASK,
    PERMISSIONS.CITIZEN_PREFS,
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

// Only safe delegable publishing permission can ever be stored in extraPermissions;
// privilege-escalation permissions like users:manage or settings:manage cannot be granted ad-hoc.
const ALLOWED_EXTRA_PERMISSIONS = new Set([PERMISSIONS.ORDERS_PUBLISH]);

export function normalizeRole(role) {
  if (!role) return ROLES.CITIZEN;
  const key = String(role).trim().toLowerCase();
  return LEGACY_ROLE_MAP[key] || (VALID_ROLES.includes(role) ? role : ROLES.CITIZEN);
}

export function getUserPermissions(user) {
  if (!user || user.active === false) return [];
  const role = normalizeRole(user.role);
  const base = ROLE_PERMISSIONS[role] || [];
  const extra = Array.isArray(user.extraPermissions)
    ? user.extraPermissions.filter((p) => ALLOWED_EXTRA_PERMISSIONS.has(p))
    : [];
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
 * Prevents IDOR & horizontal privilege escalation across departments / assignments:
 * - SUPER_ADMIN: full access
 * - GOVERNMENT_OFFICIAL: strictly scoped to own department (if assigned) OR orders created by user when no dept exists
 * - TRANSLATION_REVIEWER: strictly scoped to orders where `assignedReviewerId === user.id`
 * - CITIZEN: no internal staff access (published orders only via public endpoints)
 */
export function canAccessOrder(user, order) {
  if (!user || !order || user.active === false) return false;
  const role = normalizeRole(user.role);

  if (role === ROLES.SUPER_ADMIN || hasPermission(user, PERMISSIONS.ORDERS_READ_ALL)) {
    return true;
  }

  if (role === ROLES.GOVERNMENT_OFFICIAL) {
    if (user.dept) {
      return order.department === user.dept;
    }
    return order.createdById === user.id;
  }

  if (role === ROLES.TRANSLATION_REVIEWER) {
    return order.assignedReviewerId === user.id;
  }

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

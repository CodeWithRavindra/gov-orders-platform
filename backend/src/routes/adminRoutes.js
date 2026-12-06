import { Router } from 'express';
import { asyncHandler, requireAuth, requirePermission } from '../middleware/authMiddleware.js';
import { validateRequest } from '../middleware/validate.js';
import { idParamSchema } from '../schemas/commonSchemas.js';
import {
  auditLogsQuerySchema,
  createAnnouncementBodySchema,
  createGlossaryBodySchema,
  createUserBodySchema,
  glossaryDeleteQuerySchema,
  updateAnnouncementBodySchema,
  updateEnquiryBodySchema,
  updateFeedbackBodySchema,
  updateGlossaryBodySchema,
  updateSettingsBodySchema,
  updateUserBodySchema,
} from '../schemas/adminSchemas.js';
import { PERMISSIONS } from '../services/rbacService.js';
import {
  createAnnouncement,
  createGlossaryTerm,
  createUser,
  deleteAnnouncement,
  deleteGlossaryTerm,
  getAnalytics,
  getSettings,
  listAdminAnnouncements,
  listAdminEnquiries,
  listAdminFeedback,
  listGlossary,
  listUsersAndLogs,
  queryAuditLogs,
  updateAdminEnquiry,
  updateAdminFeedback,
  updateAnnouncement,
  updateGlossaryTerm,
  updateSettings,
  updateUser,
  verifyAuditLogsHandler,
} from '../controllers/adminController.js';

const router = Router();

router.get(
  '/users',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(listUsersAndLogs)
);
router.post(
  '/users',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ body: createUserBodySchema }),
  asyncHandler(createUser)
);
router.patch(
  '/users',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ body: updateUserBodySchema }),
  asyncHandler(updateUser)
);

router.get(
  '/analytics',
  asyncHandler(requirePermission(PERMISSIONS.ANALYTICS_READ, 'Forbidden: Staff analytics permission required.')),
  asyncHandler(getAnalytics)
);

router.get(
  '/feedback',
  asyncHandler(requirePermission(PERMISSIONS.ORDERS_PUBLISH, 'Forbidden: Authorized admin/publisher access required.')),
  asyncHandler(listAdminFeedback)
);
router.patch(
  '/feedback/:id',
  asyncHandler(requirePermission(PERMISSIONS.ORDERS_PUBLISH, 'Forbidden: Authorized admin/publisher access required.')),
  validateRequest({ params: idParamSchema, body: updateFeedbackBodySchema }),
  asyncHandler(updateAdminFeedback)
);

router.get(
  '/enquiries',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(listAdminEnquiries)
);
router.patch(
  '/enquiries/:id',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ params: idParamSchema, body: updateEnquiryBodySchema }),
  asyncHandler(updateAdminEnquiry)
);

router.get(
  '/announcements',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(listAdminAnnouncements)
);
router.post(
  '/announcements',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ body: createAnnouncementBodySchema }),
  asyncHandler(createAnnouncement)
);
router.patch(
  '/announcements/:id',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ params: idParamSchema, body: updateAnnouncementBodySchema }),
  asyncHandler(updateAnnouncement)
);
router.delete(
  '/announcements/:id',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ params: idParamSchema }),
  asyncHandler(deleteAnnouncement)
);

router.get(
  '/audit-logs',
  asyncHandler(requirePermission(PERMISSIONS.AUDIT_READ, 'Forbidden: SUPER_ADMIN audit permission required.')),
  validateRequest({ query: auditLogsQuerySchema }),
  asyncHandler(queryAuditLogs)
);
router.get(
  '/audit-logs/verify',
  asyncHandler(requirePermission(PERMISSIONS.AUDIT_READ, 'Forbidden: SUPER_ADMIN audit permission required.')),
  asyncHandler(verifyAuditLogsHandler)
);

router.get(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.GLOSSARY_READ, 'Forbidden: Staff glossary read permission required.')),
  asyncHandler(listGlossary)
);
router.post(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN required.')),
  validateRequest({ body: createGlossaryBodySchema }),
  asyncHandler(createGlossaryTerm)
);
router.patch(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN required.')),
  validateRequest({ body: updateGlossaryBodySchema }),
  asyncHandler(updateGlossaryTerm)
);
router.delete(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN required.')),
  validateRequest({ query: glossaryDeleteQuerySchema }),
  asyncHandler(deleteGlossaryTerm)
);

router.get(
  '/settings',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_READ, 'Forbidden: Portal settings read permission required.')),
  asyncHandler(getSettings)
);
router.patch(
  '/settings',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  validateRequest({ body: updateSettingsBodySchema }),
  asyncHandler(updateSettings)
);

export default router;

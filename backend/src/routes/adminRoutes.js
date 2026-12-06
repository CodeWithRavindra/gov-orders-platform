import { Router } from 'express';
import { asyncHandler, requireAuth, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS, ROLES } from '../services/rbacService.js';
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
  asyncHandler(createUser)
);
router.patch(
  '/users',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(updateUser)
);

router.get(
  '/analytics',
  asyncHandler(requireAuth),
  asyncHandler(async (req, res) => {
    if (req.user.role === ROLES.CITIZEN) return res.status(403).json({ error: 'Forbidden' });
    return getAnalytics(req, res);
  })
);

router.get(
  '/feedback',
  asyncHandler(requirePermission(PERMISSIONS.ORDERS_PUBLISH, 'Forbidden: Authorized admin/publisher access required.')),
  asyncHandler(listAdminFeedback)
);
router.patch(
  '/feedback/:id',
  asyncHandler(requirePermission(PERMISSIONS.ORDERS_PUBLISH, 'Forbidden: Authorized admin/publisher access required.')),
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
  asyncHandler(createAnnouncement)
);
router.patch(
  '/announcements/:id',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(updateAnnouncement)
);
router.delete(
  '/announcements/:id',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(deleteAnnouncement)
);

router.get(
  '/audit-logs',
  asyncHandler(requirePermission(PERMISSIONS.USERS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(queryAuditLogs)
);

router.get(
  '/glossary',
  asyncHandler(requireAuth),
  asyncHandler(async (req, res) => {
    if (req.user.role === ROLES.CITIZEN) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    return listGlossary(req, res);
  })
);
router.post(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN required.')),
  asyncHandler(createGlossaryTerm)
);
router.patch(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN required.')),
  asyncHandler(updateGlossaryTerm)
);
router.delete(
  '/glossary',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN required.')),
  asyncHandler(deleteGlossaryTerm)
);

router.get('/settings', asyncHandler(requireAuth), asyncHandler(getSettings));
router.patch(
  '/settings',
  asyncHandler(requirePermission(PERMISSIONS.SETTINGS_MANAGE, 'Forbidden: SUPER_ADMIN access required.')),
  asyncHandler(updateSettings)
);

export default router;

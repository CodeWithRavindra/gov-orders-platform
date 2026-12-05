import { Router } from 'express';
import { asyncHandler, requireAuth, requirePermission } from '../middleware/authMiddleware.js';
import { PERMISSIONS, ROLES } from '../services/rbacService.js';
import {
  createGlossaryTerm,
  createUser,
  deleteGlossaryTerm,
  getSettings,
  listGlossary,
  listUsersAndLogs,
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

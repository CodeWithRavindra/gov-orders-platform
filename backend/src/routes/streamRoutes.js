import { Router } from 'express';
import { asyncHandler, attachUserIfPresent } from '../middleware/authMiddleware.js';
import { bus } from '../services/eventService.js';
import { ROLES } from '../services/rbacService.js';

const router = Router();

router.get(
  '/',
  asyncHandler(attachUserIfPresent),
  (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.flushHeaders?.();

    const user = req.user;
    const isStaff = Boolean(user && user.role !== ROLES.CITIZEN);

    const sendPub = (data) => {
      res.write(`data: ${JSON.stringify(data)}\n\n`);
    };

    const sendJob = (data) => {
      if (!isStaff) return;
      if (user.role === ROLES.GOVERNMENT_OFFICIAL && data?.department && user.dept && data.department !== user.dept) {
        return;
      }
      res.write(`event: job\ndata: ${JSON.stringify(data)}\n\n`);
    };

    bus.on('pub', sendPub);
    if (isStaff) {
      bus.on('job', sendJob);
    }
    const ping = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    const cleanup = () => {
      bus.off('pub', sendPub);
      if (isStaff) {
        bus.off('job', sendJob);
      }
      clearInterval(ping);
    };

    req.on('close', cleanup);
  }
);

export default router;

import { Router } from 'express';
import { bus } from '../services/eventService.js';

const router = Router();

router.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const send = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  bus.on('pub', send);
  const ping = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  const cleanup = () => {
    bus.off('pub', send);
    clearInterval(ping);
  };

  req.on('close', cleanup);
});

export default router;

import { Router } from 'express';
import { bus } from '../services/eventService.js';

const router = Router();

router.get('/', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendPub = (data) => {
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  const sendJob = (data) => {
    res.write(`event: job\ndata: ${JSON.stringify(data)}\n\n`);
  };

  bus.on('pub', sendPub);
  bus.on('job', sendJob);
  const ping = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  const cleanup = () => {
    bus.off('pub', sendPub);
    bus.off('job', sendJob);
    clearInterval(ping);
  };

  req.on('close', cleanup);
});

export default router;

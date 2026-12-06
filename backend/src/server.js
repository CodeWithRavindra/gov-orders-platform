import app from './app.js';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';
import { recoverDueScheduledPublications } from './queues/queueManager.js';

async function start() {
  try {
    await connectDb();
    console.log(`[Backend] Connected to MongoDB (${env.mongoDb}) with GridFS storage bucket "uploads".`);
    const rec = await recoverDueScheduledPublications().catch(() => ({ recovered: 0, rearmed: 0 }));
    if (rec.recovered || rec.rearmed) {
      console.log(`[Backend] Scheduled publications recovered=${rec.recovered}, rearmed=${rec.rearmed}`);
    }
  } catch (err) {
    console.warn(`[Backend] Warning: ${err.message}`);
    console.warn('[Backend] Server will start, and DB endpoints will return 503 until MONGODB_URI is configured.');
  }

  app.listen(env.port, () => {
    console.log(`[Backend] Express API listening on http://127.0.0.1:${env.port}`);
  });
}

start();

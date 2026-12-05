import app from './app.js';
import { env } from './config/env.js';
import { connectDb } from './config/db.js';

async function start() {
  try {
    await connectDb();
    console.log(`[Backend] Connected to MongoDB (${env.mongoDb}) with GridFS storage bucket "uploads".`);
  } catch (err) {
    console.warn(`[Backend] Warning: ${err.message}`);
    console.warn('[Backend] Server will start, and DB endpoints will return 503 until MONGODB_URI is configured.');
  }

  app.listen(env.port, () => {
    console.log(`[Backend] Express API listening on http://127.0.0.1:${env.port}`);
  });
}

start();

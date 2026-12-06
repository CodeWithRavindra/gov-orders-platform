import { Redis } from 'ioredis';
import { env } from '../config/env.js';

export const JOB_EVENTS_CHANNEL = 'bharat_orders:job_events';

const g = globalThis as typeof globalThis & {
  __redisCmd?: Redis;
  __redisSub?: Redis;
  __redisPub?: Redis;
};

export function createRedisConnection(purpose = 'bullmq'): Redis | null {
  if (!env.redisUrl) return null;
  const client = new Redis(env.redisUrl, {
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...(env.redisTls ? { tls: { rejectUnauthorized: false } } : {}),
  });
  client.on('error', (err: Error) => {
    console.warn(`[Redis:${purpose}] connection error:`, err.message);
  });
  return client;
}

export function getSharedRedisClient(): Redis | null {
  if (!env.redisUrl) return null;
  if (!g.__redisCmd) {
    g.__redisCmd = createRedisConnection('cmd') ?? undefined;
  }
  return g.__redisCmd ?? null;
}

export function getRedisPublisher(): Redis | null {
  if (!env.redisUrl) return null;
  if (!g.__redisPub) {
    g.__redisPub = createRedisConnection('pub') ?? undefined;
  }
  return g.__redisPub ?? null;
}

export function subscribeToJobEvents(onMessage: (payload: Record<string, unknown>) => void): Redis | null {
  if (!env.redisUrl) return null;
  if (!g.__redisSub) {
    const sub = createRedisConnection('sub');
    if (sub) {
      sub.subscribe(JOB_EVENTS_CHANNEL).catch(() => {});
      sub.on('message', (channel: string, raw: string) => {
        if (channel !== JOB_EVENTS_CHANNEL) return;
        try {
          onMessage(JSON.parse(raw));
        } catch {}
      });
      g.__redisSub = sub;
    }
  }
  return g.__redisSub ?? null;
}

export async function closeRedisConnections(): Promise<void> {
  const clients = [g.__redisCmd, g.__redisSub, g.__redisPub].filter(Boolean) as Redis[];
  g.__redisCmd = undefined;
  g.__redisSub = undefined;
  g.__redisPub = undefined;
  await Promise.all(
    clients.map(async (c) => {
      try {
        await c.quit();
      } catch {
        c.disconnect();
      }
    })
  );
}

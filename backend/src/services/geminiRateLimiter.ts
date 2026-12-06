const parsedRpm = Number(process.env.GEMINI_RPM_LIMIT || 14);
const DEFAULT_MIN_INTERVAL_MS =
  process.env.VITEST || process.env.NODE_ENV === 'test'
    ? 0
    : parsedRpm > 0
      ? Math.ceil(60000 / parsedRpm)
      : 4286;

let gate: Promise<void> = Promise.resolve();
let nextAllowedAt = 0;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Serialize Gemini API request starts so concurrent callers stay within
 * the Gemini Free Tier per-minute request quota (15 RPM on flash-lite).
 * The first request after an idle period runs immediately with 0ms delay.
 */
export async function scheduleGeminiSlot(minIntervalMs = DEFAULT_MIN_INTERVAL_MS): Promise<void> {
  const prev = gate;
  let release!: () => void;
  gate = new Promise<void>((resolve) => {
    release = resolve;
  });

  await prev;
  try {
    const now = Date.now();
    if (nextAllowedAt > now) {
      await sleep(nextAllowedAt - now);
    }
    nextAllowedAt = Math.max(Date.now(), nextAllowedAt) + Math.max(0, minIntervalMs);
  } finally {
    release();
  }
}

/** Push back the next allowed Gemini slot after a 429 rate-limit response. */
export function bumpGeminiCooldown(waitMs: number): void {
  if (!Number.isFinite(waitMs) || waitMs <= 0) return;
  const target = Date.now() + waitMs;
  if (target > nextAllowedAt) {
    nextAllowedAt = target;
  }
}

/**
 * Extract retry delay (in ms) from HTTP Retry-After or Google Gemini 429 JSON error payloads
 * (e.g. details[].retryDelay = "4s" or "Please retry in 4.378651395s.").
 */
export function extractRetryDelayMs(
  payload: Record<string, any> | null | undefined,
  retryAfterHeader?: string | null
): number | null {
  if (retryAfterHeader) {
    const asNum = Number(retryAfterHeader);
    if (Number.isFinite(asNum) && asNum > 0) {
      return Math.ceil((asNum + 0.5) * 1000);
    }
  }

  const details = payload?.error?.details;
  if (Array.isArray(details)) {
    for (const d of details) {
      const delayStr = typeof d?.retryDelay === 'string' ? d.retryDelay : '';
      const m = delayStr.match(/(\d+(?:\.\d+)?)s/i);
      if (m) {
        return Math.ceil((Number(m[1]) + 0.5) * 1000);
      }
    }
  }

  const msg = typeof payload?.error?.message === 'string' ? payload.error.message : '';
  const msgMatch = msg.match(/retry in\s+(\d+(?:\.\d+)?)s/i);
  if (msgMatch) {
    return Math.ceil((Number(msgMatch[1]) + 0.5) * 1000);
  }

  return null;
}

/** Test-only helper to clear cooldown state between unit tests if needed. */
export function resetGeminiRateLimiterForTests(): void {
  nextAllowedAt = 0;
}

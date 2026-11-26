import { getDbClient } from "./db/index.ts";
import { checkRateLimit } from "./security.ts";

let lastPruneAt = 0;

/**
 * Persistent SQLite / Turso LibSQL rate limiter safe across serverless cold starts
 * and multi-instance cloud deployments, with automatic in-memory fallback on transient DB error.
 */
export async function checkRateLimitPersistent(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<{ allowed: boolean; remaining: number; retryAfterSec: number }> {
  const now = Date.now();
  const nextReset = now + windowMs;
  try {
    const client = await getDbClient();

    if (now - lastPruneAt > 60_000) {
      lastPruneAt = now;
      await client.execute({
        sql: "DELETE FROM rate_limits WHERE reset_at <= ?",
        args: [now]
      });
    }

    const res = await client.execute({
      sql: `
        INSERT INTO rate_limits (key, count, reset_at)
        VALUES (?, 1, ?)
        ON CONFLICT(key) DO UPDATE SET
          count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
          reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
        RETURNING count, reset_at
      `,
      args: [key, nextReset, now, now, nextReset]
    });

    const row = res.rows[0];
    const count = Number(row?.count ?? row?.[0] ?? 1);
    const resetAt = Number(row?.reset_at ?? row?.[1] ?? nextReset);

    if (count > maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000))
      };
    }

    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSec: 0
    };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs);
  }
}

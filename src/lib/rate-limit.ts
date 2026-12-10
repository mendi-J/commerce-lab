import "server-only";
import { prisma } from "./db";
import { tooManyRequests } from "./errors";

/**
 * Fixed-window rate limiter backed by Postgres so it holds across serverless instances.
 * Throws a 429 AppError when `limit` is exceeded within `windowSec`.
 */
export async function rateLimit(key: string, limit: number, windowSec: number) {
  if (process.env.RATE_LIMIT_DISABLED === "true") return;
  const rows = await prisma.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
    VALUES (${key}, 1, now() + make_interval(secs => ${windowSec}))
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimitBucket"."resetAt" < now() THEN 1 ELSE "RateLimitBucket"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" < now() THEN now() + make_interval(secs => ${windowSec}) ELSE "RateLimitBucket"."resetAt" END
    RETURNING "count", "resetAt"`;
  const row = rows[0];
  if (row && row.count > limit) {
    throw tooManyRequests(Math.max(1, Math.ceil((new Date(row.resetAt).getTime() - Date.now()) / 1000)));
  }
}

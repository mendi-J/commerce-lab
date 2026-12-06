import { route } from "@/lib/api";
import { AppError, badRequest, forbidden, notFound, unauthorized } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { randomCode } from "@/lib/ids";
import { zodFieldErrors } from "@/lib/validation";
import { z } from "zod";
import { assertTestLabEnabled } from "@/server/test-lab";

/**
 * Test Lab API failure endpoints. Each answers with a genuine HTTP status produced by the normal API
 * wrapper, so responses carry a request ID and are written to the application log.
 */
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const delayFrom = (q: Record<string, string>, max: number, fallback: number) => {
  const n = Number(q.delayMs ?? fallback);
  return Number.isFinite(n) ? Math.min(Math.max(Math.round(n), 0), max) : fallback;
};

const probeSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  quantity: z.number().int().min(1, "Quantity must be at least 1"),
  deliveryMethod: z.enum(["STANDARD", "EXPRESS", "PICKUP"], { error: "Choose a delivery method" }),
});

async function handle(ctx: { params: { scenario: string }; query: Record<string, string>; user: { id: string }; body: () => Promise<unknown> }) {
  assertTestLabEnabled();
  switch (ctx.params.scenario) {
    case "bad-request":
      throw badRequest("Test Lab: the request was malformed (missing required header X-Test-Lab-Token)");
    case "unauthorized":
      throw unauthorized("Test Lab: credentials were not accepted for this resource");
    case "forbidden":
      throw forbidden("Test Lab: you do not have permission to access this resource");
    case "not-found":
      throw notFound("Test Lab resource");
    case "validation": {
      const body = await ctx.body().catch(() => ({}));
      const r = probeSchema.safeParse(body && Object.keys(body as object).length ? body : { email: "not-an-email", quantity: 0 });
      if (r.success) return { ok: true, note: "Payload was valid" };
      throw new AppError(422, "VALIDATION_ERROR", "Test Lab: the payload failed validation", { fields: zodFieldErrors(r.error) });
    }
    case "rate-limit": {
      // A fresh bucket with a limit of 2: the third call inside one request trips the real limiter.
      const bucket = `testlab-429:${ctx.user.id}:${randomCode(6)}`;
      for (let i = 0; i < 3; i++) await rateLimit(bucket, 2, 30);
      return { ok: true, note: "Rate limiting is disabled in this environment (RATE_LIMIT_DISABLED=true)" };
    }
    case "server-error":
      throw new Error("Test Lab: simulated unhandled exception in request handler");
    case "bad-gateway":
      throw new AppError(502, "BAD_GATEWAY", "Test Lab: the upstream payment provider returned an invalid response");
    case "unavailable":
      throw new AppError(503, "SERVICE_UNAVAILABLE", "Test Lab: the service is temporarily unavailable for maintenance", { retryAfterSec: 30 });
    case "timeout": {
      const ms = delayFrom(ctx.query, 30000, 8000);
      await sleep(ms);
      throw new AppError(504, "GATEWAY_TIMEOUT", `Test Lab: the upstream service did not respond within ${ms} ms`, { waitedMs: ms });
    }
    case "slow": {
      const ms = delayFrom(ctx.query, 15000, 3000);
      await sleep(ms);
      return { ok: true, delayedMs: ms };
    }
    default:
      throw notFound("Scenario");
  }
}

export const GET = route<{ scenario: string }>({ auth: "required", permission: "testlab.run" }, (ctx) => handle(ctx));
export const POST = route<{ scenario: string }>({ auth: "required", permission: "testlab.run" }, (ctx) => handle(ctx));

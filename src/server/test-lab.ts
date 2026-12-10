import "server-only";
import type { Prisma, ScenarioStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { AppError, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { log } from "@/lib/logger";
import { newScenarioRef } from "@/lib/ids";
import { getSetting, setSetting, type SimArea, type SimulationSettings } from "@/lib/settings";
import { parse } from "@/lib/validation";

/**
 * Test Lab: an admin-only console that triggers real failure and journey scenarios against this
 * deployment. Every execution is persisted as a TestScenarioRun with its steps, observations and the
 * entities it created, and is audit-logged.
 */

export type Category = "api" | "application" | "performance" | "journey";
export type Runner = "server" | "http" | "client";
export type ParamSpec = { key: string; label: string; min: number; max: number; default: number; unit: "ms" | "min" | "s" | "requests" };

export type ScenarioDef = {
  key: string;
  category: Category;
  runner: Runner;
  title: string;
  description: string;
  expected: string;
  /** HTTP scenarios: the status the endpoint must answer with. */
  expectStatus?: number;
  params?: ParamSpec[];
  /** Performance simulations: the storefront area the delay applies to. */
  area?: SimArea;
};

export const CATEGORY_LABELS: Record<Category, string> = {
  api: "API scenarios",
  application: "Application scenarios",
  performance: "Performance scenarios",
  journey: "Customer journeys",
};

const delayParam = (max: number, def: number, label = "Delay"): ParamSpec => ({ key: "delayMs", label, min: 0, max, default: def, unit: "ms" });
const minutesParam: ParamSpec = { key: "minutes", label: "Active for", min: 1, max: 30, default: 5, unit: "min" };

export const SCENARIOS: ScenarioDef[] = [
  // ── 16.1 API ──
  { key: "http.bad_request", category: "api", runner: "http", expectStatus: 400, title: "400 Bad request", description: "Endpoint rejects a malformed request.", expected: "HTTP 400 BAD_REQUEST, logged with request ID" },
  { key: "http.unauthorized", category: "api", runner: "http", expectStatus: 401, title: "401 Unauthorised", description: "Endpoint refuses the caller's credentials.", expected: "HTTP 401 UNAUTHORIZED" },
  { key: "http.forbidden", category: "api", runner: "http", expectStatus: 403, title: "403 Forbidden", description: "Caller is authenticated but lacks permission.", expected: "HTTP 403 FORBIDDEN" },
  { key: "http.not_found", category: "api", runner: "http", expectStatus: 404, title: "404 Not found", description: "Requested resource does not exist.", expected: "HTTP 404 NOT_FOUND" },
  { key: "http.validation", category: "api", runner: "http", expectStatus: 422, title: "422 Validation failure", description: "An invalid payload is posted and fails schema validation.", expected: "HTTP 422 with field errors" },
  { key: "http.rate_limit", category: "api", runner: "http", expectStatus: 429, title: "429 Rate limit exceeded", description: "Exercises the real rate limiter with a tiny limit until it trips.", expected: "HTTP 429 RATE_LIMITED with Retry-After" },
  { key: "http.server_error", category: "api", runner: "http", expectStatus: 500, title: "500 Internal server error", description: "Throws a genuine unhandled exception inside the handler.", expected: "HTTP 500, stack trace in application logs" },
  { key: "http.bad_gateway", category: "api", runner: "http", expectStatus: 502, title: "502 Bad gateway", description: "Upstream dependency returns an invalid response.", expected: "HTTP 502 BAD_GATEWAY" },
  { key: "http.unavailable", category: "api", runner: "http", expectStatus: 503, title: "503 Service unavailable", description: "Service is temporarily down for maintenance.", expected: "HTTP 503 with Retry-After" },
  { key: "http.timeout", category: "api", runner: "http", expectStatus: 504, title: "API timeout", description: "Request is held until the upstream deadline passes.", expected: "HTTP 504 GATEWAY_TIMEOUT after the delay", params: [delayParam(30000, 8000, "Hold for")] },
  { key: "http.slow", category: "api", runner: "http", expectStatus: 200, title: "Slow API response", description: "Request succeeds, but only after a configurable delay.", expected: "HTTP 200 after the delay, logged as slow", params: [delayParam(15000, 3000)] },

  // ── 16.2 Application ──
  { key: "app.failed_login", category: "application", runner: "server", title: "Failed login", description: "A test customer signs in with the wrong password.", expected: "401 Invalid email or password; failed attempt counted and audited" },
  { key: "app.expired_session", category: "application", runner: "server", title: "Expired session", description: "A session is created, forced past its expiry, then used against a protected API.", expected: "Session rejected; API answers 401 session expired" },
  { key: "app.failed_checkout", category: "application", runner: "server", title: "Failed checkout", description: "Checkout with an empty cart, then with a stale total after prices changed.", expected: "CART_EMPTY, then PRICE_CHANGED (409); no order created" },
  { key: "app.payment_declined", category: "application", runner: "server", title: "Payment declined", description: "Card payment with the issuer-decline test card.", expected: "Payment FAILED (DECLINED); order stays awaiting payment" },
  { key: "app.payment_timeout", category: "application", runner: "server", title: "Payment timeout", description: "Card payment with the network-timeout test card (about 4 seconds).", expected: "Payment FAILED (NETWORK_TIMEOUT) after the gateway wait" },
  { key: "app.insufficient_inventory", category: "application", runner: "server", title: "Insufficient inventory", description: "Adds more units than are available, then tries to reserve them directly.", expected: "INSUFFICIENT_STOCK from cart and from the reservation engine; stock unchanged" },
  { key: "app.duplicate_transaction", category: "application", runner: "server", title: "Duplicate transaction", description: "Repeats order and payment requests with the same idempotency key, then submits the same card payment twice at once.", expected: "Same order and payment returned; exactly one charge" },
  { key: "app.product_unavailable", category: "application", runner: "server", title: "Product unavailable", description: "Adds an out-of-stock product and an inactive product to a cart.", expected: "OUT_OF_STOCK and PRODUCT_UNAVAILABLE" },
  { key: "app.js_exception", category: "application", runner: "client", title: "JavaScript exception", description: "Throws during render inside an error boundary and as an uncaught error in your browser.", expected: "Both errors captured with their messages" },
  { key: "app.network_interruption", category: "application", runner: "client", title: "Network interruption", description: "Aborts an in-flight request and calls an unreachable host from your browser.", expected: "AbortError and network failure detected" },
  { key: "app.resource_failure", category: "application", runner: "client", title: "Resource loading failure", description: "Loads an image that does not exist in your browser.", expected: "Image error event fires" },

  // ── 16.3 Performance ──
  { key: "perf.slow_homepage", category: "performance", runner: "server", area: "homepage", title: "Slow homepage", description: "Adds latency to the homepage and its API.", expected: "Probe of /api/v1/home takes at least the delay", params: [delayParam(15000, 3000), minutesParam] },
  { key: "perf.slow_search", category: "performance", runner: "server", area: "search", title: "Slow search", description: "Adds latency to search results and the product listing API.", expected: "Probe of /api/v1/products takes at least the delay", params: [delayParam(15000, 3000), minutesParam] },
  { key: "perf.slow_product", category: "performance", runner: "server", area: "productDetail", title: "Slow product page", description: "Adds latency to product detail pages and API.", expected: "Probe of a product takes at least the delay", params: [delayParam(15000, 3000), minutesParam] },
  { key: "perf.slow_cart", category: "performance", runner: "server", area: "cart", title: "Slow cart", description: "Adds latency to every cart API call.", expected: "Probe of /api/v1/cart takes at least the delay", params: [delayParam(15000, 2000), minutesParam] },
  { key: "perf.slow_checkout", category: "performance", runner: "server", area: "checkout", title: "Slow checkout", description: "Adds latency to checkout preview, order placement and payment APIs.", expected: "Probe of checkout preview takes at least the delay", params: [delayParam(15000, 3000), minutesParam] },
  { key: "perf.delayed_api", category: "performance", runner: "server", area: "api", title: "Delayed API response", description: "Adds latency to the Test Lab's delayed endpoint (the 'api' area).", expected: "Probe of /api/v1/test-lab/delayed takes at least the delay", params: [delayParam(15000, 2000), minutesParam] },
  { key: "perf.large_catalogue", category: "performance", runner: "server", title: "Large product catalogue", description: "Pages through the whole catalogue 100 at a time, loads a 500-row inventory query, then repeats the full listing with concurrent shoppers.", expected: "Full catalogue loaded; timings and p95 recorded", params: [{ key: "concurrency", label: "Concurrent loads", min: 1, max: 50, default: 20, unit: "requests" }] },

  // ── 16.4 Journeys ──
  { key: "journey.registration", category: "journey", runner: "server", title: "New customer registration", description: "Registers a new customer with a session, wallet and verification email.", expected: "Customer, session, wallet and verification email created" },
  { key: "journey.login", category: "journey", runner: "server", title: "Returning customer login", description: "Registers, signs out, then signs back in.", expected: "New session issued; last login recorded" },
  { key: "journey.onboarding_complete", category: "journey", runner: "server", title: "Onboarding completion", description: "Verifies the email using the code from the mailbox, then completes all 9 steps.", expected: "Onboarding completed with address and preferences saved" },
  { key: "journey.onboarding_abandon", category: "journey", runner: "server", title: "Onboarding abandonment", description: "Completes steps 1 to 3, then stops.", expected: "Progress saved at step 4 and resumable; not completed" },
  { key: "journey.browsing", category: "journey", runner: "server", title: "Product browsing", description: "Browses a category, searches and opens three product pages.", expected: "Listings, search results and product views recorded" },
  { key: "journey.cart_abandon", category: "journey", runner: "server", title: "Cart abandonment", description: "Adds two products to the cart and leaves.", expected: "Cart persists with items; no order created" },
  { key: "journey.purchase", category: "journey", runner: "server", title: "Successful purchase", description: "Address, cart, checkout and a successful card payment.", expected: "Order CONFIRMED and PAID; stock committed" },
  { key: "journey.failed_payment", category: "journey", runner: "server", title: "Failed payment", description: "Checkout paid with a card that has insufficient funds.", expected: "Payment FAILED; order awaiting payment; stock still reserved" },
  { key: "journey.payment_retry", category: "journey", runner: "server", title: "Payment retry", description: "Declined card, then a retry with a good card.", expected: "Retry linked to the failed attempt; order paid" },
  { key: "journey.cancellation", category: "journey", runner: "server", title: "Order cancellation", description: "Pays for an order and cancels it.", expected: "Order CANCELLED; full refund COMPLETED; stock restored" },
  { key: "journey.refund", category: "journey", runner: "server", title: "Refund request", description: "Order is paid, fulfilled to delivered by an admin, then the customer requests a refund that is approved.", expected: "Refund COMPLETED; payment refunded" },
  { key: "journey.ticket_create", category: "journey", runner: "server", title: "Support ticket creation", description: "Customer raises a payment ticket.", expected: "Ticket created and auto-assigned to an agent" },
  { key: "journey.ticket_resolve", category: "journey", runner: "server", title: "Support ticket resolution", description: "Ticket raised, agent replies and resolves, customer rates it.", expected: "Ticket RESOLVED with a rating" },
];

export const scenarioByKey = (key: string) => SCENARIOS.find((s) => s.key === key);

export function assertTestLabEnabled() {
  if (!env.testLabEnabled) throw notFound("Page");
}

// ───────────── Recording ─────────────

export type StepResult = { name: string; status: "passed" | "failed" | "skipped"; durationMs: number; detail?: string };
export type EntityRef = { type: string; label: string; id: string; href?: string };
export type RunResult = {
  title: string;
  expected: string;
  params?: Record<string, number>;
  steps: StepResult[];
  observations: Record<string, unknown>;
  entities: EntityRef[];
  error?: string;
  summary?: string;
};

/** Thrown when a scenario's expected outcome was not observed. */
export class ScenarioFailure extends Error {}

export class Recorder {
  steps: StepResult[] = [];
  entities: EntityRef[] = [];
  observations: Record<string, unknown> = {};
  summary?: string;

  /** Runs a step that must succeed. */
  async step<T>(name: string, fn: () => Promise<T>, describe?: (r: T) => string | undefined): Promise<T> {
    const t = Date.now();
    try {
      const r = await fn();
      this.steps.push({ name, status: "passed", durationMs: Date.now() - t, detail: describe?.(r) });
      return r;
    } catch (err) {
      this.steps.push({ name, status: "failed", durationMs: Date.now() - t, detail: describeError(err) });
      throw err instanceof ScenarioFailure ? err : new ScenarioFailure(`${name}: ${describeError(err)}`);
    }
  }

  /** Runs a step that must fail with one of the given error codes. */
  async expectError(name: string, codes: string[], fn: () => Promise<unknown>): Promise<AppError> {
    const t = Date.now();
    try {
      await fn();
    } catch (err) {
      if (err instanceof AppError && codes.includes(err.code)) {
        this.steps.push({ name, status: "passed", durationMs: Date.now() - t, detail: `${err.status} ${err.code}: ${err.message}` });
        return err;
      }
      this.steps.push({ name, status: "failed", durationMs: Date.now() - t, detail: `Expected ${codes.join(" or ")}, got ${describeError(err)}` });
      throw new ScenarioFailure(`${name}: expected ${codes.join(" or ")}, got ${describeError(err)}`);
    }
    this.steps.push({ name, status: "failed", durationMs: Date.now() - t, detail: `Expected ${codes.join(" or ")} but the call succeeded` });
    throw new ScenarioFailure(`${name}: expected ${codes.join(" or ")} but the call succeeded`);
  }

  check(name: string, ok: boolean, detail?: string) {
    this.steps.push({ name, status: ok ? "passed" : "failed", durationMs: 0, detail });
    if (!ok) throw new ScenarioFailure(`${name}${detail ? `: ${detail}` : ""}`);
  }

  skip(name: string, detail: string) {
    this.steps.push({ name, status: "skipped", durationMs: 0, detail });
  }

  entity(e: EntityRef) {
    if (!this.entities.some((x) => x.type === e.type && x.id === e.id)) this.entities.push(e);
  }

  observe(key: string, value: unknown) {
    this.observations[key] = value;
  }
}

export function describeError(err: unknown) {
  if (err instanceof AppError) return `${err.status} ${err.code}: ${err.message}`;
  if (err instanceof Error) return err.message;
  return String(err);
}

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

async function startRun(def: ScenarioDef, actor: Actor) {
  return prisma.testScenarioRun.create({
    data: { reference: newScenarioRef(), scenarioKey: def.key, category: def.category, status: "RUNNING", triggeredById: actor.id, result: { title: def.title, expected: def.expected } },
  });
}

async function finishRun(runId: string, def: ScenarioDef, actor: Actor, meta: Meta, status: ScenarioStatus, result: RunResult, startedAt: number) {
  const durationMs = Date.now() - startedAt;
  const run = await prisma.testScenarioRun.update({
    where: { id: runId },
    data: { status, finishedAt: new Date(), durationMs, result: result as unknown as Prisma.InputJsonObject },
    include: { triggeredBy: { select: { firstName: true, lastName: true } } },
  });
  await audit({ actor, action: "testlab.scenario_run", entityType: "TestScenarioRun", entityId: run.id, result: status === "PASSED" ? "SUCCESS" : "FAILURE", metadata: { reference: run.reference, scenarioKey: def.key, category: def.category, status, durationMs }, ...meta });
  log({ level: status === "PASSED" ? "INFO" : "WARN", source: "test-lab", message: `Scenario ${def.key} ${status} (${run.reference}) in ${durationMs}ms`, userId: actor.id, context: { reference: run.reference, error: result.error } });
  return run;
}

export type ScenarioContext = { actor: Actor; meta: Meta; origin: string; params: Record<string, number>; requestToken: string | null; ref: string };
export type ScenarioFn = (rec: Recorder, ctx: ScenarioContext) => Promise<void>;

/** Executes a server-side scenario and persists the outcome. Expected failures inside the scenario make it PASS. */
export async function runServerScenario(key: string, input: unknown, actor: Actor, meta: Meta, opts: { origin: string; requestToken: string | null }, runners: Record<string, ScenarioFn>) {
  const def = scenarioByKey(key);
  if (!def || def.runner !== "server" || !runners[key]) throw notFound("Scenario");
  const params = parseParams(def, input);
  const started = Date.now();
  const run = await startRun(def, actor);
  const rec = new Recorder();
  let status: ScenarioStatus = "PASSED";
  let error: string | undefined;
  try {
    await runners[key](rec, { actor, meta, origin: opts.origin, params, requestToken: opts.requestToken, ref: run.reference });
  } catch (err) {
    status = "FAILED";
    error = describeError(err);
    if (!(err instanceof ScenarioFailure)) {
      rec.steps.push({ name: "Unexpected error", status: "failed", durationMs: 0, detail: error });
      log({ level: "ERROR", source: "test-lab", message: `Scenario ${key} crashed: ${error}`, userId: actor.id, context: { stack: err instanceof Error ? err.stack?.slice(0, 3000) : undefined } });
    }
  }
  const result: RunResult = { title: def.title, expected: def.expected, params: Object.keys(params).length ? params : undefined, steps: rec.steps, observations: rec.observations, entities: rec.entities, error, summary: rec.summary };
  return serialiseRun(await finishRun(run.id, def, actor, meta, status, result, started));
}

function parseParams(def: ScenarioDef, input: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  const raw = (input && typeof input === "object" ? (input as { params?: Record<string, unknown> }).params : undefined) ?? {};
  for (const p of def.params ?? []) {
    const v = raw[p.key] === undefined || raw[p.key] === "" ? p.default : Number(raw[p.key]);
    if (!Number.isFinite(v) || v < p.min || v > p.max) throw new AppError(400, "VALIDATION_ERROR", "Please correct the highlighted fields", { fields: { [p.key]: `${p.label} must be between ${p.min} and ${p.max} ${p.unit}` } });
    out[p.key] = Math.round(v);
  }
  return out;
}

// ───────────── Browser-observed scenarios ─────────────

const observedSchema = z.object({
  scenarioKey: z.string().min(1).max(60),
  params: z.record(z.string(), z.number()).optional(),
  observed: z.object({
    httpStatus: z.number().int().optional(),
    requestId: z.string().max(80).nullable().optional(),
    errorCode: z.string().max(80).nullable().optional(),
    message: z.string().max(1000).nullable().optional(),
    retryAfter: z.string().max(20).nullable().optional(),
    durationMs: z.number().int().min(0).max(120_000),
    passed: z.boolean().optional(),
    steps: z
      .array(z.object({ name: z.string().max(200), status: z.enum(["passed", "failed", "skipped"]), durationMs: z.number().int().min(0).max(120_000), detail: z.string().max(1000).optional() }))
      .max(20)
      .optional(),
    details: z.record(z.string(), z.union([z.string().max(1000), z.number(), z.boolean(), z.null()])).optional(),
  }),
});

/**
 * Records a scenario that runs in the admin's browser. For HTTP scenarios the server judges the outcome
 * itself: the observed status must match, and the request ID must appear in the application log.
 */
export async function recordBrowserRun(input: unknown, actor: Actor, meta: Meta) {
  const data = parse(observedSchema, input);
  const def = scenarioByKey(data.scenarioKey);
  if (!def || def.runner === "server") throw notFound("Scenario");
  const started = Date.now() - data.observed.durationMs;
  const run = await startRun(def, actor);
  const rec = new Recorder();
  const o = data.observed;
  let status: ScenarioStatus = "PASSED";

  if (def.runner === "http") {
    rec.steps.push({ name: `Request ${httpPath(def.key)}`, status: o.httpStatus ? "passed" : "failed", durationMs: o.durationMs, detail: o.httpStatus ? `HTTP ${o.httpStatus}${o.errorCode ? ` ${o.errorCode}` : ""}` : `No response: ${o.message ?? "network error"}` });
    const statusOk = o.httpStatus === def.expectStatus;
    rec.steps.push({ name: `Status is ${def.expectStatus}`, status: statusOk ? "passed" : "failed", durationMs: 0, detail: `Received ${o.httpStatus ?? "no response"}` });
    if (def.params?.some((p) => p.key === "delayMs") && data.params?.delayMs !== undefined) {
      const waited = o.durationMs >= data.params.delayMs * 0.9;
      rec.steps.push({ name: `Response took at least ${data.params.delayMs} ms`, status: waited ? "passed" : "failed", durationMs: 0, detail: `Took ${o.durationMs} ms` });
      if (!waited) status = "FAILED";
    }
    if (def.expectStatus === 429 || def.expectStatus === 503) {
      rec.steps.push({ name: "Retry-After header present", status: o.retryAfter ? "passed" : "failed", durationMs: 0, detail: o.retryAfter ? `Retry-After: ${o.retryAfter}s` : "Header missing" });
      if (!o.retryAfter) status = "FAILED";
    }
    if (o.requestId) {
      const logged = await findLog(o.requestId);
      const mustLog = (def.expectStatus ?? 0) >= 400 || def.key === "http.slow";
      rec.steps.push({ name: "Request logged in application logs", status: logged ? "passed" : mustLog ? "failed" : "skipped", durationMs: 0, detail: logged ? `${logged.level} · ${logged.message}` : "No log entry found for this request ID" });
      if (!logged && mustLog) status = "FAILED";
      if (logged) rec.observe("logLevel", logged.level);
    }
    if (!statusOk) status = "FAILED";
    rec.observe("httpStatus", o.httpStatus ?? null);
    rec.observe("requestId", o.requestId ?? null);
    rec.observe("errorCode", o.errorCode ?? null);
    rec.observe("message", o.message ?? null);
  } else {
    for (const s of o.steps ?? []) rec.steps.push(s);
    status = o.passed && (o.steps ?? []).every((s) => s.status !== "failed") ? "PASSED" : "FAILED";
    for (const [k, v] of Object.entries(o.details ?? {})) rec.observe(k, v);
    rec.observe("userAgent", meta.userAgent ?? null);
  }
  rec.observe("durationMs", o.durationMs);
  const result: RunResult = { title: def.title, expected: def.expected, params: data.params, steps: rec.steps, observations: rec.observations, entities: [], error: status === "FAILED" ? (rec.steps.find((s) => s.status === "failed")?.detail ?? "Expected outcome not observed") : undefined };
  return serialiseRun(await finishRun(run.id, def, actor, meta, status, result, started));
}

export const httpPath = (key: string) => `/api/v1/test-lab/http/${key.replace("http.", "").replace(/_/g, "-")}`;

/** Log writes are fire-and-forget, so give them a moment to land. */
async function findLog(requestId: string) {
  for (let i = 0; i < 6; i++) {
    const row = await prisma.appLog.findFirst({ where: { requestId }, orderBy: { createdAt: "desc" }, select: { level: true, message: true } });
    if (row) return row;
    await new Promise((r) => setTimeout(r, 250));
  }
  return null;
}

// ───────────── Simulations ─────────────

export async function activeSimulations() {
  const sim = await getSetting("simulation");
  const now = Date.now();
  return (Object.entries(sim) as [SimArea, { delayMs: number; until: string }][])
    .filter(([, v]) => v && new Date(v.until).getTime() > now)
    .map(([area, v]) => ({ area, delayMs: v.delayMs, until: v.until }));
}

export async function setSimulation(area: SimArea, delayMs: number, minutes: number) {
  const current = await getSetting("simulation");
  const next: SimulationSettings = { ...current, [area]: { delayMs: Math.min(Math.max(delayMs, 0), 15000), until: new Date(Date.now() + minutes * 60_000).toISOString() } };
  await setSetting("simulation", next);
}

export async function clearSimulations(actor: Actor, meta: Meta, area?: SimArea) {
  const current = await getSetting("simulation");
  const next: SimulationSettings = area ? Object.fromEntries(Object.entries(current).filter(([k]) => k !== area)) : {};
  await setSetting("simulation", next);
  await audit({ actor, action: "testlab.simulation_cleared", entityType: "Setting", entityId: "simulation", metadata: { area: area ?? "all" }, ...meta });
  return activeSimulations();
}

// ───────────── History ─────────────

const runInclude = { triggeredBy: { select: { firstName: true, lastName: true } } } as const;
type RunRow = Prisma.TestScenarioRunGetPayload<{ include: typeof runInclude }>;

export function serialiseRun(r: RunRow) {
  const def = scenarioByKey(r.scenarioKey);
  return {
    id: r.id,
    reference: r.reference,
    scenarioKey: r.scenarioKey,
    title: def?.title ?? r.scenarioKey,
    category: r.category,
    status: r.status,
    startedAt: r.startedAt.toISOString(),
    finishedAt: r.finishedAt?.toISOString() ?? null,
    durationMs: r.durationMs,
    triggeredBy: r.triggeredBy ? `${r.triggeredBy.firstName} ${r.triggeredBy.lastName}` : null,
    result: r.result as unknown as RunResult,
  };
}
export type RunView = ReturnType<typeof serialiseRun>;

const historySchema = z.object({
  category: z.enum(["api", "application", "performance", "journey"]).optional(),
  status: z.enum(["RUNNING", "PASSED", "FAILED"]).optional(),
  scenario: z.string().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listRuns(filter: Record<string, unknown>) {
  const f = parse(historySchema, filter);
  // A run still RUNNING after 5 minutes was interrupted (e.g. a server restart).
  await prisma.testScenarioRun.updateMany({ where: { status: "RUNNING", startedAt: { lt: new Date(Date.now() - 5 * 60_000) } }, data: { status: "FAILED", finishedAt: new Date() } });
  const where: Prisma.TestScenarioRunWhereInput = { ...(f.category ? { category: f.category } : {}), ...(f.status ? { status: f.status } : {}), ...(f.scenario ? { scenarioKey: f.scenario } : {}) };
  const [rows, total, counts] = await Promise.all([
    prisma.testScenarioRun.findMany({ where, include: runInclude, orderBy: { startedAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    prisma.testScenarioRun.count({ where }),
    prisma.testScenarioRun.groupBy({ by: ["status"], _count: { _all: true } }),
  ]);
  return { items: rows.map(serialiseRun), total, page: f.page, pageSize: f.pageSize, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) };
}

export async function getRun(ref: string) {
  const r = await prisma.testScenarioRun.findFirst({ where: { OR: [{ reference: ref }, { id: ref }] }, include: runInclude });
  if (!r) throw notFound("Run");
  return serialiseRun(r);
}

/** Latest run per scenario, for the "last result" column. */
export async function lastRuns() {
  const rows = await prisma.testScenarioRun.findMany({ distinct: ["scenarioKey"], orderBy: [{ scenarioKey: "asc" }, { startedAt: "desc" }], include: runInclude });
  return Object.fromEntries(rows.map((r) => [r.scenarioKey, serialiseRun(r)]));
}

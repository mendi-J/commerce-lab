import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { Prisma, type RoleName } from "@prisma/client";
import { ZodError } from "zod";
import { AppError, forbidden, unauthorized } from "./errors";
import { env } from "./env";
import { newRequestId } from "./ids";
import { log } from "./logger";
import { rateLimit } from "./rate-limit";
import { simulatedDelay, type SimArea } from "./settings";
import { zodFieldErrors } from "./validation";
import { SESSION_COOKIE, tokenFromRequestParts, userFromToken, type CurrentUser } from "./auth/session";
import { can, type Permission } from "./auth/rbac";
import type { AuditActor } from "./audit";

export type RouteContext<P> = {
  req: NextRequest;
  params: P;
  user: CurrentUser | null;
  requestId: string;
  ip: string | null;
  userAgent: string | null;
  query: Record<string, string>;
  /** Parsed JSON body ({} when empty). */
  body: () => Promise<unknown>;
};

export type AuthedContext<P> = RouteContext<P> & { user: CurrentUser; actor: NonNullable<AuditActor> };

type BaseOptions = {
  rateLimit?: { name: string; limit: number; windowSec: number; by?: "ip" | "user" };
  sim?: SimArea;
};
type PublicOptions = BaseOptions & { auth?: "none" | "optional" };
type PrivateOptions = BaseOptions & { auth: "required"; roles?: RoleName[]; permission?: Permission };

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/**
 * The caller's IP address, used for rate limiting and audit records.
 *
 * Behind Cloudflare, `cf-connecting-ip` is set by Cloudflare's edge and cannot be supplied by the
 * client, so it always wins. `x-forwarded-for` / `x-real-ip` are only trusted when that header is
 * absent: local development, the Docker image behind its own proxy, and the local Workers preview.
 */
export function clientIp(req: NextRequest): string | null {
  const cf = req.headers.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const fwd = req.headers.get("x-forwarded-for");
  return fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || null;
}

function allowedOrigins(req: NextRequest) {
  const origins = new Set<string>([new URL(env.appUrl).origin, req.nextUrl.origin]);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (host) {
    const proto = req.headers.get("x-forwarded-proto") ?? req.nextUrl.protocol.replace(":", "");
    origins.add(`${proto}://${host}`);
  }
  return origins;
}

/** CSRF defence for cookie-authenticated mutations: the request must come from our own origin. */
function checkOrigin(req: NextRequest, cookieAuth: boolean) {
  if (!MUTATING.has(req.method)) return;
  const origin = req.headers.get("origin") ?? (req.headers.get("referer") ? new URL(req.headers.get("referer")!).origin : null);
  if (!origin) {
    if (cookieAuth) throw new AppError(403, "CSRF_REJECTED", "Request origin could not be verified");
    return;
  }
  if (!allowedOrigins(req).has(origin)) throw new AppError(403, "CSRF_REJECTED", "Cross-site request rejected");
}

export function errorResponse(err: unknown, requestId: string) {
  let status = 500;
  let body: { code: string; message: string; details?: unknown };
  if (err instanceof AppError) {
    status = err.status;
    body = { code: err.code, message: err.message, details: err.details };
  } else if (err instanceof ZodError) {
    status = 400;
    body = { code: "VALIDATION_ERROR", message: "Please correct the highlighted fields", details: { fields: zodFieldErrors(err) } };
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
    status = 409;
    body = { code: "CONFLICT", message: "A record with these details already exists" };
  } else if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2025") {
    status = 404;
    body = { code: "NOT_FOUND", message: "Resource not found" };
  } else {
    body = { code: "INTERNAL_ERROR", message: "Something went wrong on our side. Please try again." };
  }
  const res = NextResponse.json({ error: { ...body, requestId } }, { status });
  res.headers.set("x-request-id", requestId);
  if ((status === 429 || status === 503) && err instanceof AppError && typeof err.details?.retryAfterSec === "number") {
    res.headers.set("retry-after", String(err.details.retryAfterSec));
  }
  return res;
}

export function json(data: unknown, init?: { status?: number; headers?: Record<string, string> }) {
  return NextResponse.json({ data }, { status: init?.status ?? 200, headers: init?.headers });
}

export function route<P = Record<string, string>>(
  opts: PrivateOptions,
  handler: (ctx: AuthedContext<P>) => Promise<unknown>,
): (req: NextRequest, ctx: { params: Promise<P> }) => Promise<Response>;
export function route<P = Record<string, string>>(
  opts: PublicOptions,
  handler: (ctx: RouteContext<P>) => Promise<unknown>,
): (req: NextRequest, ctx: { params: Promise<P> }) => Promise<Response>;
export function route<P>(
  opts: PublicOptions | PrivateOptions,
  handler: (ctx: never) => Promise<unknown>,
) {
  return async (req: NextRequest, routeCtx: { params: Promise<P> }) => {
    const started = Date.now();
    const requestId = req.headers.get("x-request-id")?.slice(0, 64) || newRequestId();
    const ip = clientIp(req);
    const userAgent = req.headers.get("user-agent");
    let user: CurrentUser | null = null;
    try {
      const tok = tokenFromRequestParts(req.cookies.get(SESSION_COOKIE)?.value, req.headers.get("authorization"));
      checkOrigin(req, tok?.via === "cookie");
      if (opts.auth && opts.auth !== "none") user = await userFromToken(tok?.token);
      if (opts.auth === "required") {
        if (!user) throw unauthorized(tok ? "Your session has expired. Please sign in again." : "Authentication required");
        const p = opts as PrivateOptions;
        if (p.roles && !p.roles.includes(user.role)) throw forbidden();
        if (p.permission && !can(user.role, p.permission)) throw forbidden();
      }
      if (opts.rateLimit) {
        const by = opts.rateLimit.by === "user" && user ? `u:${user.id}` : `ip:${ip ?? "unknown"}`;
        await rateLimit(`${opts.rateLimit.name}:${by}`, opts.rateLimit.limit, opts.rateLimit.windowSec);
      }
      if (opts.sim) await simulatedDelay(opts.sim);

      let cachedBody: unknown;
      const ctx = {
        req,
        params: (await routeCtx.params) ?? ({} as P),
        user,
        actor: user ? { id: user.id, role: user.role } : null,
        requestId,
        ip,
        userAgent,
        query: Object.fromEntries(req.nextUrl.searchParams.entries()),
        body: async () => {
          if (cachedBody !== undefined) return cachedBody;
          const text = await req.text();
          try {
            cachedBody = text ? JSON.parse(text) : {};
          } catch {
            throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON");
          }
          return cachedBody;
        },
      };
      const result = await (handler as (c: typeof ctx) => Promise<unknown>)(ctx);
      const res = result instanceof Response ? result : json(result ?? null);
      res.headers.set("x-request-id", requestId);
      const durationMs = Date.now() - started;
      if (MUTATING.has(req.method) || durationMs > 2000) {
        log({
          level: durationMs > 2000 ? "WARN" : "INFO",
          source: "api",
          message: `${req.method} ${req.nextUrl.pathname} ${res.status}`,
          requestId,
          method: req.method,
          path: req.nextUrl.pathname,
          statusCode: res.status,
          durationMs,
          userId: user?.id,
        });
      }
      return res;
    } catch (err) {
      const res = errorResponse(err, requestId);
      const durationMs = Date.now() - started;
      log({
        level: res.status >= 500 ? "ERROR" : "WARN",
        source: "api",
        message: `${req.method} ${req.nextUrl.pathname} ${res.status}: ${err instanceof Error ? err.message : String(err)}`,
        requestId,
        method: req.method,
        path: req.nextUrl.pathname,
        statusCode: res.status,
        durationMs,
        userId: user?.id,
        context: res.status >= 500 && err instanceof Error ? { stack: err.stack?.slice(0, 4000) } : undefined,
      });
      return res;
    }
  };
}

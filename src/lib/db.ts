import "server-only";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Database access for every runtime CommerceLab ships to.
 *
 * - Node.js (`next dev`, `next start`, the Docker image, tests): one long-lived client per
 *   process on `DATABASE_URL`, exactly as before.
 * - Cloudflare Workers (OpenNext): Workers may not share I/O objects such as sockets between
 *   requests, so each request gets its own client. It connects through the `HYPERDRIVE` binding,
 *   which keeps the real connection pool next to the database. The client is keyed on the
 *   request's ExecutionContext, so the page render, route handler and `after()` work of one request
 *   all share one client, and a new request never sees the previous request's connection.
 *
 * Callers keep using the `prisma` export and the `Tx` type unchanged.
 */

/** Interactive transaction limits: long enough for checkout and payments, short enough that a
 * stuck transaction releases its pooled connection quickly. */
const TRANSACTION_OPTIONS = { maxWait: 5_000, timeout: 15_000 } as const;

const log: ("query" | "warn" | "error")[] = process.env.PRISMA_LOG === "query" ? ["query", "warn", "error"] : ["warn", "error"];

export const isWorkersRuntime = () => typeof navigator !== "undefined" && navigator.userAgent === "Cloudflare-Workers";

// ── Node.js ────────────────────────────────────────────────────────────────
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function nodeClient(): PrismaClient {
  if (!globalForPrisma.prisma) {
    globalForPrisma.prisma = new PrismaClient({ log, transactionOptions: TRANSACTION_OPTIONS });
  }
  return globalForPrisma.prisma;
}

// ── Cloudflare Workers ─────────────────────────────────────────────────────
const requestClients = new WeakMap<object, PrismaClient>();

function workersClient(): PrismaClient {
  const { env, ctx } = getCloudflareContext();
  const existing = requestClients.get(ctx);
  if (existing) return existing;

  const connectionString = env.HYPERDRIVE?.connectionString;
  if (!connectionString) throw new Error("The HYPERDRIVE binding is not configured for this Worker");
  // maxUses: 1 closes each connection after one use instead of pooling it in the isolate (Workers
  // forbids reusing sockets across requests); Hyperdrive does the real pooling.
  const adapter = new PrismaPg({ connectionString, maxUses: 1 });
  const client = new PrismaClient({ adapter, log, transactionOptions: TRANSACTION_OPTIONS });
  requestClients.set(ctx, client);
  return client;
}

/** The Prisma client for the current runtime (and, on Workers, the current request). */
export function getPrisma(): PrismaClient {
  return isWorkersRuntime() ? workersClient() : nodeClient();
}

/**
 * Drop-in replacement for the previous module-level client: every property access resolves the
 * right client for the current runtime and request, so `prisma.user.findMany()`,
 * `prisma.$transaction(...)` and `prisma.$queryRaw\`...\`` behave exactly as before.
 */
export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

export type Tx = Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$extends">;

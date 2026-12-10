import { NextResponse } from "next/server";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { isWorkersRuntime, prisma } from "@/lib/db";
import { env } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Worker version metadata (wrangler `version_metadata` binding); absent outside Cloudflare. */
function workerVersion(): { id: string; tag?: string } | null {
  if (!isWorkersRuntime()) return null;
  try {
    const meta = getCloudflareContext().env.CF_VERSION_METADATA;
    return meta?.id ? { id: meta.id, tag: meta.tag || undefined } : null;
  } catch {
    return null;
  }
}

/**
 * Liveness, database connectivity and deployment identity, for smoke tests and rollback checks.
 * Returns 503 when the database is unreachable. Never includes connection details or error text.
 */
export async function GET() {
  const started = Date.now();
  let database: { status: "up" | "down"; latencyMs?: number } = { status: "down" };
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = { status: "up", latencyMs: Date.now() - started };
  } catch {
    database = { status: "down" };
  }
  const ok = database.status === "up";
  const worker = workerVersion();
  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      service: "commercelab",
      version: process.env.npm_package_version ?? "0.1.0",
      environment: env.appEnv,
      commit: process.env.GIT_COMMIT_SHA || "unknown",
      runtime: worker ? "cloudflare-workers" : "nodejs",
      ...(worker ? { workerVersion: worker } : { uptimeSeconds: Math.round(process.uptime()) }),
      timestamp: new Date().toISOString(),
      checks: { database },
    },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}

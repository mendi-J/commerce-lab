import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Liveness + database connectivity. Returns 503 when the database is unreachable. */
export async function GET() {
  const started = Date.now();
  let database: { status: "up" | "down"; latencyMs?: number; error?: string } = { status: "down" };
  try {
    await prisma.$queryRaw`SELECT 1`;
    database = { status: "up", latencyMs: Date.now() - started };
  } catch (err) {
    database = { status: "down", error: err instanceof Error ? err.message.split("\n")[0].slice(0, 200) : "unknown" };
  }
  const ok = database.status === "up";
  return NextResponse.json(
    {
      status: ok ? "ok" : "degraded",
      service: "commercelab",
      version: process.env.npm_package_version ?? "0.1.0",
      environment: process.env.NODE_ENV,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: { database },
    },
    { status: ok ? 200 : 503, headers: { "cache-control": "no-store" } },
  );
}

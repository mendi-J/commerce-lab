import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { openApiDocument } from "@/server/openapi";

export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(openApiDocument(env.appUrl), { headers: { "cache-control": "public, max-age=300" } });
}

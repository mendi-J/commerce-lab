import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { parse } from "@/lib/validation";
import { lagosMidnight } from "./date-range";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD").optional();
const nextDay = (d: string) => new Date(lagosMidnight(d).getTime() + 86_400_000);

export const auditFilterSchema = z.object({
  q: z.string().trim().max(120).optional(),
  actor: z.string().trim().max(120).optional(),
  entityType: z.string().trim().max(40).optional(),
  result: z.enum(["SUCCESS", "FAILURE"]).optional(),
  from: day,
  to: day,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function listAuditLogs(filter: Record<string, unknown>) {
  const f = parse(auditFilterSchema, filter);
  const where: Prisma.AuditLogWhereInput = {
    ...(f.entityType ? { entityType: f.entityType } : {}),
    ...(f.result ? { result: f.result } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: lagosMidnight(f.from) } : {}), ...(f.to ? { lt: nextDay(f.to) } : {}) } } : {}),
    ...(f.actor ? { actor: { OR: [{ email: { contains: f.actor, mode: "insensitive" } }, { lastName: { contains: f.actor, mode: "insensitive" } }] } } : {}),
    ...(f.q ? { OR: [{ action: { contains: f.q, mode: "insensitive" } }, { entityId: f.q }, { ipAddress: f.q }] } : {}),
  };
  const [items, total, entityTypes] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
      include: { actor: { select: { id: true, email: true, firstName: true, lastName: true } } },
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({ distinct: ["entityType"], select: { entityType: true }, orderBy: { entityType: "asc" } }),
  ]);
  return { items, total, page: f.page, pageSize: f.pageSize, entityTypes: entityTypes.map((e) => e.entityType) };
}

export const appLogFilterSchema = z.object({
  q: z.string().trim().max(200).optional(),
  level: z.enum(["DEBUG", "INFO", "WARN", "ERROR"]).optional(),
  source: z.string().trim().max(40).optional(),
  requestId: z.string().trim().max(64).optional(),
  status: z.enum(["2xx", "4xx", "5xx"]).optional(),
  from: day,
  to: day,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

export async function listAppLogs(filter: Record<string, unknown>) {
  const f = parse(appLogFilterSchema, filter);
  const statusRange = f.status ? { "2xx": [200, 300], "4xx": [400, 500], "5xx": [500, 600] }[f.status] : null;
  const where: Prisma.AppLogWhereInput = {
    ...(f.level ? { level: f.level } : {}),
    ...(f.source ? { source: f.source } : {}),
    ...(f.requestId ? { requestId: f.requestId } : {}),
    ...(statusRange ? { statusCode: { gte: statusRange[0], lt: statusRange[1] } } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: lagosMidnight(f.from) } : {}), ...(f.to ? { lt: nextDay(f.to) } : {}) } } : {}),
    ...(f.q ? { OR: [{ message: { contains: f.q, mode: "insensitive" } }, { path: { contains: f.q, mode: "insensitive" } }] } : {}),
  };
  const since = new Date(Date.now() - 24 * 3600 * 1000);
  const [items, total, sources, levels24h] = await Promise.all([
    prisma.appLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    prisma.appLog.count({ where }),
    prisma.appLog.findMany({ distinct: ["source"], select: { source: true }, orderBy: { source: "asc" } }),
    prisma.appLog.groupBy({ by: ["level"], where: { createdAt: { gte: since } }, _count: { _all: true } }),
  ]);
  return {
    items,
    total,
    page: f.page,
    pageSize: f.pageSize,
    sources: sources.map((s) => s.source),
    last24h: Object.fromEntries(levels24h.map((l) => [l.level, l._count._all])) as Record<string, number>,
  };
}

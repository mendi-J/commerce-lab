import "server-only";
import { prisma } from "@/lib/db";

/** Simulated outgoing messages for /dev/mailbox, newest first. SMS messages use "sms.*" templates. */
export async function listDevMessages(opts: { to?: string; kind?: "email" | "sms" | ""; page: number; pageSize: number }) {
  const where = {
    ...(opts.to ? { to: { contains: opts.to, mode: "insensitive" as const } } : {}),
    ...(opts.kind === "sms" ? { template: { startsWith: "sms." } } : opts.kind === "email" ? { NOT: { template: { startsWith: "sms." } } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.emailMessage.findMany({ where, orderBy: { createdAt: "desc" }, skip: (opts.page - 1) * opts.pageSize, take: opts.pageSize }),
    prisma.emailMessage.count({ where }),
  ]);
  return { items, total };
}

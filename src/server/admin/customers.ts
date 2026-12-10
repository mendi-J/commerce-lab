import "server-only";
import type { Prisma, UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { notFound, unprocessable } from "@/lib/errors";
import { parse } from "@/lib/validation";
import { ONBOARDING_STEPS, setUserStatus } from "@/server/account";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

export const customerFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "DEACTIVATION_REQUESTED", "DEACTIVATED", "SUSPENDED"]).optional(),
  verified: z.enum(["yes", "no"]).optional(),
  sort: z.enum(["newest", "oldest", "spend"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listCustomers(filter: Record<string, unknown>) {
  const f = parse(customerFilterSchema, filter);
  const digits = f.q?.replace(/\D/g, "");
  const where: Prisma.UserWhereInput = {
    role: { name: "CUSTOMER" },
    ...(f.status ? { status: f.status } : {}),
    ...(f.verified === "yes" ? { emailVerifiedAt: { not: null } } : f.verified === "no" ? { emailVerifiedAt: null } : {}),
    ...(f.q
      ? {
          OR: [
            { email: { contains: f.q, mode: "insensitive" } },
            { firstName: { contains: f.q, mode: "insensitive" } },
            { lastName: { contains: f.q, mode: "insensitive" } },
            // Phones are stored as +234…; match on the significant digits of what the admin typed.
            ...(digits && digits.length >= 4 ? [{ phone: { contains: digits.replace(/^0/, "").replace(/^234/, "") } }] : []),
          ],
        }
      : {}),
  };
  const total = await prisma.user.count({ where });
  let ids: string[] | null = null;
  if (f.sort === "spend") {
    // Sort by lifetime spend needs an aggregate, so resolve the page of ids in SQL first.
    const all = await prisma.user.findMany({ where, select: { id: true } });
    const spend = await prisma.payment.groupBy({ by: ["userId"], where: { userId: { in: all.map((u) => u.id) }, purpose: "ORDER", status: { in: ["SUCCESSFUL", "REFUNDED"] } }, _sum: { amount: true } });
    const m = new Map(spend.map((s) => [s.userId, s._sum.amount ?? 0]));
    ids = all.map((u) => u.id).sort((a, b) => (m.get(b) ?? 0) - (m.get(a) ?? 0)).slice((f.page - 1) * f.pageSize, f.page * f.pageSize);
  }
  const users = await prisma.user.findMany({
    where: ids ? { id: { in: ids } } : where,
    orderBy: { createdAt: f.sort === "oldest" ? "asc" : "desc" },
    ...(ids ? {} : { skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    select: {
      id: true, email: true, firstName: true, lastName: true, phone: true, status: true, createdAt: true, lastLoginAt: true, emailVerifiedAt: true,
      profile: { select: { avatarUrl: true, onboardingCompletedAt: true } },
      _count: { select: { orders: true } },
    },
  });
  const spent = await prisma.payment.groupBy({
    by: ["userId"],
    where: { userId: { in: users.map((u) => u.id) }, purpose: "ORDER", status: { in: ["SUCCESSFUL", "REFUNDED"] } },
    _sum: { amount: true, refundedAmount: true },
  });
  const spentBy = new Map(spent.map((s) => [s.userId, (s._sum.amount ?? 0) - (s._sum.refundedAmount ?? 0)]));
  const rows = users.map((u) => ({
    id: u.id,
    name: `${u.firstName} ${u.lastName}`,
    email: u.email,
    phone: u.phone,
    status: u.status,
    avatarUrl: u.profile?.avatarUrl ?? null,
    emailVerified: !!u.emailVerifiedAt,
    onboarded: !!u.profile?.onboardingCompletedAt,
    joinedAt: u.createdAt,
    lastLoginAt: u.lastLoginAt,
    orders: u._count.orders,
    totalSpent: spentBy.get(u.id) ?? 0,
  }));
  if (ids) rows.sort((a, b) => ids!.indexOf(a.id) - ids!.indexOf(b.id));
  const counts = await prisma.user.groupBy({ by: ["status"], where: { role: { name: "CUSTOMER" } }, _count: { _all: true } });
  return { items: rows, total, page: f.page, pageSize: f.pageSize, statusCounts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])) as Partial<Record<UserStatus, number>> };
}

export async function getCustomer(id: string) {
  const user = await prisma.user.findFirst({
    where: { id, role: { name: "CUSTOMER" } },
    include: {
      profile: true,
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }] },
      wallet: { include: { transactions: { orderBy: { createdAt: "desc" }, take: 8 } } },
      orders: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, reference: true, status: true, paymentStatus: true, total: true, createdAt: true, _count: { select: { items: true } } } },
      payments: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, reference: true, method: true, purpose: true, status: true, amount: true, createdAt: true, order: { select: { reference: true } } } },
      tickets: { orderBy: { createdAt: "desc" }, take: 10, select: { id: true, reference: true, subject: true, status: true, priority: true, createdAt: true } },
      refunds: { orderBy: { createdAt: "desc" }, take: 5, select: { id: true, reference: true, amount: true, status: true, reason: true, createdAt: true } },
      sessions: { where: { revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { lastSeenAt: "desc" }, take: 5, select: { id: true, ipAddress: true, userAgent: true, lastSeenAt: true, createdAt: true } },
    },
  });
  if (!user) throw notFound("Customer");
  const [activity, stats, refunded, deactivationRequest] = await Promise.all([
    prisma.auditLog.findMany({
      where: { OR: [{ actorId: id }, { entityType: "User", entityId: id }] },
      orderBy: { createdAt: "desc" },
      take: 20,
      select: { id: true, action: true, entityType: true, entityId: true, result: true, ipAddress: true, createdAt: true, actorId: true, actorRole: true, metadata: true },
    }),
    prisma.payment.aggregate({ where: { userId: id, purpose: "ORDER", status: { in: ["SUCCESSFUL", "REFUNDED"] } }, _sum: { amount: true, refundedAmount: true }, _count: { _all: true } }),
    prisma.refund.aggregate({ where: { userId: id, status: "COMPLETED" }, _sum: { amount: true } }),
    prisma.auditLog.findFirst({ where: { actorId: id, action: "account.deactivation_requested" }, orderBy: { createdAt: "desc" }, select: { createdAt: true, metadata: true } }),
  ]);
  const orderCount = await prisma.order.count({ where: { userId: id } });
  const { passwordHash: _ph, failedLoginCount, lockedUntil, ...safe } = user;
  void _ph;
  const step = user.profile?.onboardingStep ?? 1;
  return {
    ...safe,
    security: { failedLoginCount, lockedUntil },
    onboarding: {
      completed: !!user.profile?.onboardingCompletedAt,
      completedAt: user.profile?.onboardingCompletedAt ?? null,
      step,
      stepTitle: ONBOARDING_STEPS.find((s) => s.step === step)?.title ?? "",
      totalSteps: ONBOARDING_STEPS.length,
      skipped: user.profile?.onboardingSkipped ?? [],
    },
    stats: {
      orders: orderCount,
      paidOrders: stats._count._all,
      totalSpent: (stats._sum.amount ?? 0) - (stats._sum.refundedAmount ?? 0),
      refunded: refunded._sum.amount ?? 0,
      walletBalance: user.wallet?.balance ?? 0,
    },
    deactivationRequest: deactivationRequest ? { at: deactivationRequest.createdAt, reason: (deactivationRequest.metadata as { reason?: string })?.reason ?? null } : null,
    activity,
  };
}

export const customerStatusSchema = z.object({
  action: z.enum(["suspend", "reactivate", "approve_deactivation", "reject_deactivation"]),
});

/** Admin status actions on a customer. Each maps onto setUserStatus, which audits and revokes sessions. */
export async function changeCustomerStatus(actor: Actor, id: string, input: unknown, meta: Meta) {
  const { action } = parse(customerStatusSchema, input);
  const user = await prisma.user.findFirst({ where: { id, role: { name: "CUSTOMER" } }, select: { status: true } });
  if (!user) throw notFound("Customer");
  const rules: Record<typeof action, { from: UserStatus[]; to: "ACTIVE" | "SUSPENDED" | "DEACTIVATED" }> = {
    suspend: { from: ["ACTIVE", "DEACTIVATION_REQUESTED"], to: "SUSPENDED" },
    reactivate: { from: ["SUSPENDED", "DEACTIVATED"], to: "ACTIVE" },
    approve_deactivation: { from: ["DEACTIVATION_REQUESTED"], to: "DEACTIVATED" },
    reject_deactivation: { from: ["DEACTIVATION_REQUESTED"], to: "ACTIVE" },
  };
  const rule = rules[action];
  if (!rule.from.includes(user.status)) {
    throw unprocessable(`This action isn't available for a customer whose account is ${user.status.toLowerCase().replace(/_/g, " ")}`, "INVALID_STATUS_CHANGE");
  }
  return setUserStatus(actor, id, rule.to, meta);
}

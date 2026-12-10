import "server-only";
import { prisma } from "@/lib/db";

/** Audit entries for one entity, newest first, with the actor's name. */
export function auditTrail(entityType: string, entityId: string, take = 30) {
  return prisma.auditLog.findMany({
    where: { entityType, entityId },
    orderBy: { createdAt: "desc" },
    take,
    include: { actor: { select: { id: true, firstName: true, lastName: true, email: true } } },
  });
}

export async function refundCounts() {
  const rows = await prisma.refund.groupBy({ by: ["status"], _count: { _all: true }, _sum: { amount: true } });
  const by = Object.fromEntries(rows.map((r) => [r.status, { count: r._count._all, amount: r._sum.amount ?? 0 }]));
  return { byStatus: by, open: (by.REQUESTED?.count ?? 0) + (by.UNDER_REVIEW?.count ?? 0) };
}

export async function orderQueueCounts() {
  const [cancellationRequests, toFulfil, awaitingPayment] = await Promise.all([
    prisma.order.count({ where: { cancellationRequestedAt: { not: null }, status: { not: "CANCELLED" } } }),
    prisma.order.count({ where: { status: { in: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"] } } }),
    prisma.order.count({ where: { status: { in: ["AWAITING_PAYMENT", "PAYMENT_PENDING"] } } }),
  ]);
  return { cancellationRequests, toFulfil, awaitingPayment };
}

export async function reviewQueueCounts() {
  const [reported, pending, hidden] = await Promise.all([
    prisma.review.count({ where: { reportCount: { gt: 0 }, status: { not: "REJECTED" } } }),
    prisma.review.count({ where: { status: "PENDING" } }),
    prisma.review.count({ where: { status: "HIDDEN" } }),
  ]);
  return { reported, pending, hidden };
}

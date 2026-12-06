import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { inventorySummary } from "@/server/inventory";
import { bucketKeys, lastMonths, previousRange, type DateRange } from "./date-range";

const n = (v: bigint | number | null | undefined) => Number(v ?? 0);

/** Lagos-local timestamp of a UTC `timestamp` column, for bucketing. */
const local = (col: string) => Prisma.raw(`(${col} AT TIME ZONE 'UTC' AT TIME ZONE 'Africa/Lagos')`);

const PENDING_ORDER = ["AWAITING_PAYMENT", "PAYMENT_PENDING"] as const;
const OPEN_PAYMENT = ["INITIATED", "PENDING", "PROCESSING"] as const;
/** A REFUNDED payment was successful first, so it still counts as a successful transaction and towards gross revenue. */
const SUCCESS_PAYMENT = ["SUCCESSFUL", "REFUNDED"] as const;

async function revenue(from: Date, to: Date) {
  const [gross, refunds] = await Promise.all([
    prisma.payment.aggregate({ where: { purpose: "ORDER", status: { in: [...SUCCESS_PAYMENT] }, completedAt: { gte: from, lt: to } }, _sum: { amount: true } }),
    prisma.refund.aggregate({ where: { status: "COMPLETED", completedAt: { gte: from, lt: to } }, _sum: { amount: true } }),
  ]);
  const g = gross._sum.amount ?? 0;
  const r = refunds._sum.amount ?? 0;
  return { gross: g, refunded: r, net: g - r };
}

async function headline(from: Date, to: Date) {
  const inRange = { gte: from, lt: to };
  const [rev, newCustomers, orders, ordersByStatus, payments] = await Promise.all([
    revenue(from, to),
    prisma.user.count({ where: { role: { name: "CUSTOMER" }, createdAt: inRange } }),
    prisma.order.count({ where: { createdAt: inRange } }),
    prisma.order.groupBy({ by: ["status"], where: { createdAt: inRange }, _count: { _all: true } }),
    prisma.payment.groupBy({ by: ["status"], where: { createdAt: inRange }, _count: { _all: true } }),
  ]);
  const os = (s: string[]) => ordersByStatus.filter((o) => s.includes(o.status)).reduce((a, o) => a + o._count._all, 0);
  const ps = (s: readonly string[]) => payments.filter((p) => s.includes(p.status)).reduce((a, p) => a + p._count._all, 0);
  return {
    revenue: rev,
    newCustomers,
    orders,
    pendingOrders: os([...PENDING_ORDER]),
    completedOrders: os(["DELIVERED"]),
    cancelledOrders: os(["CANCELLED"]),
    transactions: payments.reduce((a, p) => a + p._count._all, 0),
    successfulTransactions: ps(SUCCESS_PAYMENT),
    failedTransactions: ps(["FAILED"]),
    pendingTransactions: ps(OPEN_PAYMENT),
  };
}

const delta = (cur: number, prev: number) => (prev === 0 ? (cur === 0 ? 0 : null) : Math.round(((cur - prev) / prev) * 1000) / 10);

export async function getDashboard(range: DateRange) {
  const { from, to } = range;
  const prev = previousRange(range);
  const fmt = range.granularity === "hour" ? "YYYY-MM-DD HH24" : "YYYY-MM-DD";

  const [cur, before, totalCustomers, activeCustomers, totalProducts, inventory, openRefunds, openTickets] = await Promise.all([
    headline(from, to),
    headline(prev.from, prev.to),
    prisma.user.count({ where: { role: { name: "CUSTOMER" } } }),
    prisma.$queryRaw<{ c: bigint }[]>`
      SELECT COUNT(*) AS c FROM "User" u JOIN "Role" r ON r.id = u."roleId"
      WHERE r.name = 'CUSTOMER' AND (
        (u."lastLoginAt" >= ${from} AND u."lastLoginAt" < ${to})
        OR EXISTS (SELECT 1 FROM "Order" o WHERE o."userId" = u.id AND o."createdAt" >= ${from} AND o."createdAt" < ${to})
      )`,
    prisma.product.count({ where: { status: { not: "ARCHIVED" } } }),
    inventorySummary(),
    prisma.refund.count({ where: { status: { in: ["REQUESTED", "UNDER_REVIEW"] } } }),
    prisma.supportTicket.count({ where: { status: { notIn: ["RESOLVED", "CLOSED"] } } }),
  ]);

  const [salesRows, txRows, monthRows, regRows, statusRows, methodRows, topRows, catRows] = await Promise.all([
    prisma.$queryRaw<{ k: string; revenue: bigint; payments: bigint }[]>`
      SELECT to_char(${local(`"completedAt"`)}, ${fmt}) AS k, SUM(amount) AS revenue, COUNT(*) AS payments
      FROM "Payment" WHERE purpose = 'ORDER' AND status IN ('SUCCESSFUL','REFUNDED') AND "completedAt" >= ${from} AND "completedAt" < ${to}
      GROUP BY 1`,
    prisma.$queryRaw<{ k: string; successful: bigint; failed: bigint }[]>`
      SELECT to_char(${local(`"createdAt"`)}, ${fmt}) AS k,
        COUNT(*) FILTER (WHERE status IN ('SUCCESSFUL','REFUNDED')) AS successful,
        COUNT(*) FILTER (WHERE status = 'FAILED') AS failed
      FROM "Payment" WHERE "createdAt" >= ${from} AND "createdAt" < ${to}
      GROUP BY 1`,
    prisma.$queryRaw<{ k: string; revenue: bigint }[]>`
      SELECT to_char(${local(`"completedAt"`)}, 'YYYY-MM') AS k, SUM(amount) AS revenue
      FROM "Payment" WHERE purpose = 'ORDER' AND status IN ('SUCCESSFUL','REFUNDED') AND "completedAt" >= now() - interval '13 months'
      GROUP BY 1`,
    prisma.$queryRaw<{ k: string; c: bigint }[]>`
      SELECT to_char(${local(`u."createdAt"`)}, ${fmt}) AS k, COUNT(*) AS c
      FROM "User" u JOIN "Role" r ON r.id = u."roleId"
      WHERE r.name = 'CUSTOMER' AND u."createdAt" >= ${from} AND u."createdAt" < ${to}
      GROUP BY 1`,
    prisma.order.groupBy({ by: ["status"], where: { createdAt: { gte: from, lt: to } }, _count: { _all: true } }),
    prisma.payment.groupBy({ by: ["method"], where: { status: { in: [...SUCCESS_PAYMENT] }, completedAt: { gte: from, lt: to } }, _count: { _all: true }, _sum: { amount: true } }),
    prisma.$queryRaw<{ id: string; name: string; units: bigint; revenue: bigint }[]>`
      SELECT oi."productId" AS id, MAX(oi."productName") AS name, SUM(oi.quantity - oi."refundedQuantity") AS units, SUM(oi."lineTotal") AS revenue
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId"
      WHERE o."paymentStatus" IN ('PAID','PARTIALLY_REFUNDED') AND o."paidAt" >= ${from} AND o."paidAt" < ${to}
      GROUP BY oi."productId" ORDER BY units DESC, revenue DESC LIMIT 8`,
    prisma.$queryRaw<{ name: string; units: bigint; revenue: bigint; orders: bigint }[]>`
      SELECT c.name, SUM(oi.quantity - oi."refundedQuantity") AS units, SUM(oi."lineTotal") AS revenue, COUNT(DISTINCT o.id) AS orders
      FROM "OrderItem" oi JOIN "Order" o ON o.id = oi."orderId" JOIN "Product" p ON p.id = oi."productId" JOIN "Category" c ON c.id = p."categoryId"
      WHERE o."paymentStatus" IN ('PAID','PARTIALLY_REFUNDED') AND o."paidAt" >= ${from} AND o."paidAt" < ${to}
      GROUP BY c.name ORDER BY revenue DESC`,
  ]);

  const keys = bucketKeys(range);
  const fill = <R extends { k: string }, T>(rows: R[], map: (r: R | undefined) => T) => {
    const byKey = new Map(rows.map((r) => [r.k, r]));
    return keys.map((k) => ({ bucket: k, ...map(byKey.get(k)) }));
  };
  const months = lastMonths(12);
  const monthMap = new Map(monthRows.map((r) => [r.k, n(r.revenue)]));

  return {
    range: { preset: range.preset, label: range.label, fromDay: range.fromDay, toDay: range.toDay, granularity: range.granularity, days: range.days },
    metrics: {
      totalCustomers,
      newCustomers: cur.newCustomers,
      activeCustomers: n(activeCustomers[0]?.c),
      totalProducts,
      availableUnits: inventory.availableUnits,
      lowStock: inventory.lowStock,
      outOfStock: inventory.outOfStock,
      orders: cur.orders,
      pendingOrders: cur.pendingOrders,
      completedOrders: cur.completedOrders,
      cancelledOrders: cur.cancelledOrders,
      transactions: cur.transactions,
      successfulTransactions: cur.successfulTransactions,
      failedTransactions: cur.failedTransactions,
      pendingTransactions: cur.pendingTransactions,
      grossRevenue: cur.revenue.gross,
      refundedAmount: cur.revenue.refunded,
      netRevenue: cur.revenue.net,
      openRefunds,
      openTickets,
    },
    deltas: {
      netRevenue: delta(cur.revenue.net, before.revenue.net),
      grossRevenue: delta(cur.revenue.gross, before.revenue.gross),
      orders: delta(cur.orders, before.orders),
      newCustomers: delta(cur.newCustomers, before.newCustomers),
      transactions: delta(cur.transactions, before.transactions),
    },
    charts: {
      salesTrend: fill(salesRows, (r) => ({ revenue: n(r?.revenue), payments: n(r?.payments) })),
      dailyTransactions: fill(txRows, (r) => ({ successful: n(r?.successful), failed: n(r?.failed) })),
      monthlyRevenue: months.map((m) => ({ month: m, revenue: monthMap.get(m) ?? 0 })),
      registrations: fill(regRows, (r) => ({ customers: n(r?.c) })),
      orderStatus: statusRows.map((s) => ({ status: s.status, count: s._count._all })).sort((a, b) => b.count - a.count),
      paymentMethods: methodRows.map((m) => ({ method: m.method, count: m._count._all, amount: m._sum.amount ?? 0 })).sort((a, b) => b.amount - a.amount),
      successVsFailed: { successful: cur.successfulTransactions, failed: cur.failedTransactions, pending: cur.pendingTransactions },
      topProducts: topRows.map((r) => ({ id: r.id, name: r.name, units: n(r.units), revenue: n(r.revenue) })),
      categoryPerformance: catRows.map((r) => ({ name: r.name, units: n(r.units), revenue: n(r.revenue), orders: n(r.orders) })),
    },
  };
}

export type DashboardData = Awaited<ReturnType<typeof getDashboard>>;

/** Overview for support agents, who don't have dashboard.view. */
export async function supportOverview(agentId: string) {
  const open = { status: { notIn: ["RESOLVED", "CLOSED"] as ("RESOLVED" | "CLOSED")[] } };
  const [mine, unassigned, escalated, allOpen, awaitingCustomer, recent] = await Promise.all([
    prisma.supportTicket.count({ where: { ...open, assignedAgentId: agentId } }),
    prisma.supportTicket.count({ where: { ...open, assignedAgentId: null } }),
    prisma.supportTicket.count({ where: { status: "ESCALATED" } }),
    prisma.supportTicket.count({ where: open }),
    prisma.supportTicket.count({ where: { status: "AWAITING_CUSTOMER", assignedAgentId: agentId } }),
    prisma.supportTicket.findMany({
      where: { ...open, assignedAgentId: agentId },
      orderBy: [{ lastActivityAt: "desc" }],
      take: 8,
      select: { id: true, reference: true, subject: true, status: true, priority: true, lastActivityAt: true, user: { select: { firstName: true, lastName: true } } },
    }),
  ]);
  return { mine, unassigned, escalated, allOpen, awaitingCustomer, recent };
}

import "server-only";
import { prisma } from "@/lib/db";

/** Read models for the customer account pages (server components only). */
export async function accountOverview(userId: string) {
  const [user, recentOrders, orderCount, openTickets, unread, notifications] = await Promise.all([
    prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: {
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        status: true,
        emailVerifiedAt: true,
        phoneVerifiedAt: true,
        createdAt: true,
        wallet: { select: { balance: true } },
        profile: { select: { avatarUrl: true, onboardingStep: true, onboardingCompletedAt: true, onboardingSkipped: true } },
        _count: { select: { addresses: true } },
      },
    }),
    prisma.order.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: 3,
      select: { id: true, reference: true, status: true, paymentStatus: true, total: true, createdAt: true, _count: { select: { items: true } } },
    }),
    prisma.order.count({ where: { userId } }),
    prisma.supportTicket.count({ where: { userId, status: { in: ["OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED"] } } }),
    prisma.notification.count({ where: { userId, readAt: null } }),
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 4, select: { id: true, title: true, createdAt: true, readAt: true, link: true } }),
  ]);
  return { user, recentOrders, orderCount, openTickets, unread, notifications };
}

/** Orders and payments a customer can link to a support ticket. */
export async function ticketLinkOptions(userId: string) {
  const [orders, payments] = await Promise.all([
    prisma.order.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, reference: true, total: true, status: true, createdAt: true } }),
    prisma.payment.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: 30, select: { reference: true, amount: true, method: true, status: true, orderId: true, createdAt: true } }),
  ]);
  return { orders, payments };
}

const REOPEN_WINDOW_DAYS = 14;

/** Mirrors the reopen rule in support.reopenTicket so the UI only offers it when allowed. */
export function ticketReopenAllowed(t: { status: string; closedAt: Date | null; resolvedAt: Date | null; updatedAt: Date }, now = Date.now()) {
  if (t.status !== "RESOLVED" && t.status !== "CLOSED") return false;
  const closedAt = t.closedAt ?? t.resolvedAt ?? t.updatedAt;
  return now - closedAt.getTime() <= REOPEN_WINDOW_DAYS * 86400_000;
}

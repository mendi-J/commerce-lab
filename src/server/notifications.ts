import "server-only";
import { runInBackground } from "@/lib/background";
import { prisma, type Tx } from "@/lib/db";
import { sendEmail } from "@/lib/email";
import { notFound } from "@/lib/errors";

export const NOTIFICATION_TYPES = {
  REGISTRATION: "account",
  EMAIL_VERIFIED: "account",
  LOGIN_SECURITY: "security",
  PROFILE_UPDATED: "account",
  ORDER_PLACED: "orders",
  ORDER_CONFIRMED: "orders",
  ORDER_SHIPPED: "orders",
  ORDER_DELIVERED: "orders",
  ORDER_CANCELLED: "orders",
  PAYMENT_SUCCESSFUL: "payments",
  PAYMENT_FAILED: "payments",
  PAYMENT_PENDING: "payments",
  REFUND_REQUESTED: "refunds",
  REFUND_APPROVED: "refunds",
  REFUND_REJECTED: "refunds",
  REFUND_COMPLETED: "refunds",
  TICKET_CREATED: "support",
  TICKET_UPDATED: "support",
  TICKET_RESOLVED: "support",
  PROMOTION: "promotions",
} as const;

export type NotificationType = keyof typeof NOTIFICATION_TYPES;
export type NotificationCategory = (typeof NOTIFICATION_TYPES)[NotificationType];

export const NOTIFICATION_CATEGORIES: { key: NotificationCategory; label: string; description: string; locked?: boolean }[] = [
  { key: "security", label: "Security alerts", description: "Sign-ins and password changes", locked: true },
  { key: "account", label: "Account updates", description: "Registration, verification and profile changes" },
  { key: "orders", label: "Orders & delivery", description: "Order confirmation, shipping and delivery" },
  { key: "payments", label: "Payments", description: "Successful, failed and pending payments" },
  { key: "refunds", label: "Refunds", description: "Refund requests and outcomes" },
  { key: "support", label: "Support", description: "Replies and updates on your tickets" },
  { key: "promotions", label: "Promotions", description: "Deals, discount codes and announcements" },
];

export type NotificationPrefs = Partial<Record<NotificationCategory, { inApp?: boolean; email?: boolean }>>;

export const DEFAULT_NOTIFICATION_PREFS: Required<NotificationPrefs> = {
  security: { inApp: true, email: true },
  account: { inApp: true, email: true },
  orders: { inApp: true, email: true },
  payments: { inApp: true, email: true },
  refunds: { inApp: true, email: true },
  support: { inApp: true, email: true },
  promotions: { inApp: true, email: false },
};

export function resolvePrefs(raw: unknown): Required<NotificationPrefs> {
  const prefs = (raw ?? {}) as NotificationPrefs;
  const out = { ...DEFAULT_NOTIFICATION_PREFS };
  for (const c of NOTIFICATION_CATEGORIES) {
    out[c.key] = { ...DEFAULT_NOTIFICATION_PREFS[c.key], ...(prefs[c.key] ?? {}) };
    if (c.locked) out[c.key] = { inApp: true, email: true };
  }
  return out;
}

type NotifyInput = { userId: string; type: NotificationType; title: string; body: string; link?: string };

/**
 * Creates an in-app notification and a simulated email, honouring the user's preferences.
 * Pass `tx` to make the in-app notification part of a business transaction; emails are always sent
 * after the fact (best effort) so a mail failure never rolls back an order or payment.
 */
export async function notify(input: NotifyInput, tx: Tx = prisma) {
  const category = NOTIFICATION_TYPES[input.type];
  const user = await tx.user.findUnique({
    where: { id: input.userId },
    select: { email: true, firstName: true, profile: { select: { notificationPrefs: true } } },
  });
  if (!user) return;
  const prefs = resolvePrefs(user.profile?.notificationPrefs)[category];
  if (prefs.inApp !== false) {
    await tx.notification.create({
      data: { userId: input.userId, type: input.type, title: input.title, body: input.body, link: input.link },
    });
  }
  if (prefs.email) {
    const link = input.link ? `\n\nView: ${process.env.APP_URL ?? ""}${input.link}` : "";
    runInBackground(
      sendEmail({
        to: user.email,
        subject: input.title,
        body: `Hi ${user.firstName},\n\n${input.body}${link}\n\n— CommerceLab`,
        template: `notification.${input.type.toLowerCase()}`,
      }),
    );
  }
}

export async function listNotifications(userId: string, opts: { page: number; pageSize: number; unreadOnly?: boolean }) {
  const where = { userId, ...(opts.unreadOnly ? { readAt: null } : {}) };
  const [items, total, unread] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.notification.count({ where }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ]);
  return { items, total, unread, page: opts.page, pageSize: opts.pageSize };
}

export const unreadCount = (userId: string) => prisma.notification.count({ where: { userId, readAt: null } });

export async function markRead(userId: string, id: string) {
  const res = await prisma.notification.updateMany({ where: { id, userId }, data: { readAt: new Date() } });
  if (res.count === 0) throw notFound("Notification");
}

export async function markAllRead(userId: string) {
  const res = await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: new Date() } });
  return { updated: res.count };
}

/** Broadcast a promotional announcement to customers who allow promotions. */
export async function broadcastPromotion(input: { title: string; body: string; link?: string }) {
  const customers = await prisma.user.findMany({
    where: { role: { name: "CUSTOMER" }, status: "ACTIVE" },
    select: { id: true, profile: { select: { notificationPrefs: true } } },
  });
  const recipients = customers.filter((c) => resolvePrefs(c.profile?.notificationPrefs).promotions.inApp !== false);
  await prisma.notification.createMany({
    data: recipients.map((c) => ({ userId: c.id, type: "PROMOTION", title: input.title, body: input.body, link: input.link })),
  });
  return { recipients: recipients.length };
}

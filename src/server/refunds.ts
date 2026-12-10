import "server-only";
import type { Order, OrderStatus, Prisma, Refund, RefundReason, RefundStatus } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { conflict, notFound, unprocessable, validationError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { newRefundRef } from "@/lib/ids";
import { getSetting } from "@/lib/settings";
import { parse } from "@/lib/validation";
import { addHistory } from "./orders";
import { restock } from "./inventory";
import { creditWallet, transition } from "./payments";
import { notify } from "./notifications";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

export const REFUND_REASON_LABELS: Record<RefundReason, string> = {
  PRODUCT_DAMAGED: "Product damaged",
  WRONG_PRODUCT: "Wrong product delivered",
  NOT_RECEIVED: "Product not received",
  DUPLICATE_PAYMENT: "Duplicate payment",
  CUSTOMER_CANCELLATION: "Customer cancellation",
  QUALITY_ISSUE: "Product quality issue",
  OTHER: "Other",
};

const OPEN: RefundStatus[] = ["REQUESTED", "UNDER_REVIEW", "APPROVED", "PROCESSING"];
/** Reasons where the goods come back to the warehouse and can be resold. */
const RESTOCK_REASONS: RefundReason[] = ["WRONG_PRODUCT", "CUSTOMER_CANCELLATION"];

async function event(tx: Tx, refundId: string, status: RefundStatus, note?: string | null, actorId?: string | null) {
  await tx.refundEvent.create({ data: { refundId, status, note: note ?? undefined, actorId: actorId ?? undefined } });
}

export const refundRequestSchema = z.object({
  orderItemId: z.string().optional().nullable(),
  quantity: z.coerce.number().int().min(1).optional().nullable(),
  reason: z.enum(Object.keys(REFUND_REASON_LABELS) as [RefundReason, ...RefundReason[]], { error: "Choose a reason" }),
  description: z.string().trim().min(10, "Describe the problem in at least 10 characters").max(1000),
});

/** Refundable amount for part of an order: the line's share of goods value after discount, plus VAT. */
export function itemRefundAmount(order: Pick<Order, "subtotal" | "discountAmount" | "tax">, lineValue: number) {
  if (order.subtotal === 0) return 0;
  return Math.round((lineValue / order.subtotal) * (order.subtotal - order.discountAmount + order.tax));
}

export async function requestRefund(actor: Actor, orderId: string, input: unknown, meta: Meta) {
  const data = parse(refundRequestSchema, input);
  const { refundWindowDays } = await getSetting("commerce");
  return prisma.$transaction(async (tx) => {
    const order = await tx.order.findFirst({ where: { id: orderId, userId: actor.id }, include: { items: true, refunds: true, payments: true } });
    if (!order) throw notFound("Order");
    if (!["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus)) throw unprocessable("Only paid orders can be refunded", "ORDER_NOT_PAID");
    if (order.refunds.some((r) => OPEN.includes(r.status))) throw conflict("There is already a refund request in progress for this order", "REFUND_IN_PROGRESS");
    if (["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"].includes(order.status) && data.reason !== "DUPLICATE_PAYMENT") {
      throw unprocessable("This order hasn't shipped yet. Cancel the order instead of requesting a refund.", "USE_CANCELLATION");
    }
    if (["PRODUCT_DAMAGED", "WRONG_PRODUCT", "QUALITY_ISSUE"].includes(data.reason) && order.status !== "DELIVERED") {
      throw unprocessable("This reason applies once the order has been delivered", "REFUND_REASON_NOT_ELIGIBLE");
    }
    if (order.status === "DELIVERED" && order.deliveredAt && Date.now() - order.deliveredAt.getTime() > refundWindowDays * 86400_000) {
      throw unprocessable(`Refunds must be requested within ${refundWindowDays} days of delivery`, "REFUND_WINDOW_CLOSED");
    }
    if (!["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"].includes(order.status)) {
      throw unprocessable("This order isn't eligible for a refund", "ORDER_NOT_REFUNDABLE");
    }
    const payment = order.payments.find((p) => p.status === "SUCCESSFUL");
    if (!payment) throw unprocessable("No successful payment found for this order", "NO_REFUNDABLE_PAYMENT");
    const alreadyRefunded = order.refunds.filter((r) => r.status === "COMPLETED").reduce((s, r) => s + r.amount, 0);

    let amount: number;
    let quantity: number | null = null;
    if (data.orderItemId) {
      const item = order.items.find((i) => i.id === data.orderItemId);
      if (!item) throw validationError({ orderItemId: "Choose an item from this order" });
      const remaining = item.quantity - item.refundedQuantity;
      quantity = data.quantity ?? remaining;
      if (remaining <= 0) throw validationError({ orderItemId: "This item has already been refunded" });
      if (quantity > remaining) throw validationError({ quantity: `You can refund at most ${remaining}` });
      amount = Math.min(itemRefundAmount(order, item.unitPrice * quantity), order.total - alreadyRefunded);
    } else {
      amount = order.total - alreadyRefunded;
    }
    if (amount <= 0) throw unprocessable("Nothing left to refund on this order", "NOTHING_TO_REFUND");

    const refund = await tx.refund.create({
      data: { reference: newRefundRef(), orderId: order.id, paymentId: payment.id, orderItemId: data.orderItemId || null, quantity, userId: actor.id, amount, reason: data.reason, description: data.description },
    });
    await event(tx, refund.id, "REQUESTED", data.description, actor.id);
    await tx.order.update({ where: { id: order.id }, data: { status: "REFUND_REQUESTED" } });
    await addHistory(tx, order.id, "REFUND_REQUESTED", `Refund ${refund.reference} requested: ${REFUND_REASON_LABELS[data.reason]}`, actor.id);
    await audit({ actor, action: "refund.requested", entityType: "Refund", entityId: refund.id, metadata: { reference: refund.reference, orderReference: order.reference, amount, reason: data.reason }, ...meta }, tx);
    await notify({ userId: actor.id, type: "REFUND_REQUESTED", title: `Refund requested for ${order.reference}`, body: `We've received your refund request for ₦${amount.toLocaleString("en-NG")}. We'll review it within 2 business days.`, link: `/account/refunds/${refund.id}` }, tx);
    return refund;
  });
}

/** The order status the order should return to when a refund doesn't close it out. */
async function statusBeforeRefund(tx: Tx, orderId: string): Promise<OrderStatus> {
  const last = await tx.orderStatusHistory.findFirst({
    where: { orderId, status: { notIn: ["REFUND_REQUESTED", "REFUNDED"] } },
    orderBy: { createdAt: "desc" },
  });
  return last?.status ?? "DELIVERED";
}

/** Executes an approved refund through the simulated payment engine and updates order, payment and stock. */
async function executeRefund(tx: Tx, refund: Refund, actor: Actor) {
  await tx.refund.update({ where: { id: refund.id }, data: { status: "PROCESSING" } });
  await event(tx, refund.id, "PROCESSING", "Refund sent to payment processor", actor.id);
  const payment = await tx.payment.findUniqueOrThrow({ where: { id: refund.paymentId } });
  if (payment.status !== "SUCCESSFUL") throw unprocessable(`The original payment is ${payment.status.toLowerCase()} and can't be refunded`, "PAYMENT_NOT_REFUNDABLE");
  const refundedAmount = payment.refundedAmount + refund.amount;
  if (refundedAmount > payment.amount) throw unprocessable("Refund exceeds the amount paid", "REFUND_EXCEEDS_PAYMENT");

  if (payment.method === "WALLET") {
    await creditWallet(tx, refund.userId, refund.amount, "REFUND", `Refund ${refund.reference}`, payment.id);
  }
  // Card, transfer and USSD refunds are returned to source by the simulated processor (instant in this sandbox).
  await tx.payment.update({ where: { id: payment.id }, data: { refundedAmount } });
  if (refundedAmount === payment.amount) {
    await transition(tx, { ...payment, refundedAmount }, "REFUNDED", { action: "refund", message: `Fully refunded via ${refund.reference}`, actor });
  } else {
    const attempts = await tx.paymentAttempt.count({ where: { paymentId: payment.id } });
    await tx.paymentAttempt.create({ data: { paymentId: payment.id, attemptNumber: attempts + 1, action: "partial_refund", fromStatus: "SUCCESSFUL", toStatus: "SUCCESSFUL", outcomeCode: "PARTIAL_REFUND", message: `₦${refund.amount} refunded via ${refund.reference}` } });
  }

  const order = await tx.order.findUniqueOrThrow({ where: { id: refund.orderId }, include: { items: true } });
  const fullyRefunded = refundedAmount >= order.total;
  let restockLines: { productId: string; quantity: number }[] = [];
  if (refund.orderItemId) {
    const item = order.items.find((i) => i.id === refund.orderItemId)!;
    await tx.orderItem.update({ where: { id: item.id }, data: { refundedQuantity: { increment: refund.quantity ?? item.quantity } } });
    restockLines = [{ productId: item.productId, quantity: refund.quantity ?? item.quantity }];
  } else if (order.status !== "CANCELLED") {
    restockLines = order.items.map((i) => ({ productId: i.productId, quantity: i.quantity - i.refundedQuantity })).filter((l) => l.quantity > 0);
    for (const i of order.items) await tx.orderItem.update({ where: { id: i.id }, data: { refundedQuantity: i.quantity } });
  }
  if (RESTOCK_REASONS.includes(refund.reason) && restockLines.length && order.status !== "CANCELLED") {
    await restock(tx, restockLines, refund.reference, `Returned: ${REFUND_REASON_LABELS[refund.reason]}`, actor.id);
  }
  const nextStatus: OrderStatus = order.status === "CANCELLED" ? "CANCELLED" : fullyRefunded ? "REFUNDED" : await statusBeforeRefund(tx, order.id);
  await tx.order.update({ where: { id: order.id }, data: { paymentStatus: fullyRefunded ? "REFUNDED" : "PARTIALLY_REFUNDED", status: nextStatus } });
  if (nextStatus !== order.status) await addHistory(tx, order.id, nextStatus, `Refund ${refund.reference} completed (₦${refund.amount.toLocaleString("en-NG")})`, actor.id);

  const done = await tx.refund.update({ where: { id: refund.id }, data: { status: "COMPLETED", completedAt: new Date() } });
  await event(tx, refund.id, "COMPLETED", payment.method === "WALLET" ? "Credited to wallet" : `Returned to original ${payment.method.replace("_", " ").toLowerCase()}`, actor.id);
  await notify({ userId: refund.userId, type: "REFUND_COMPLETED", title: "Refund completed", body: `₦${refund.amount.toLocaleString("en-NG")} for order ${order.reference} has been refunded${payment.method === "WALLET" ? " to your wallet" : ` to your ${payment.method === "CARD" ? "card" : "bank account"}`}.`, link: `/account/refunds/${refund.id}` }, tx);
  return done;
}

/** Called inside cancelOrder for paid orders: creates an auto-approved full refund and executes it. */
export async function refundPaidOrderOnCancellation(tx: Tx, order: Order, actor: Actor, reason: string) {
  const payment = await tx.payment.findFirst({ where: { orderId: order.id, status: "SUCCESSFUL" } });
  if (!payment) return null;
  const amount = payment.amount - payment.refundedAmount;
  if (amount <= 0) return null;
  const refund = await tx.refund.create({
    data: { reference: newRefundRef(), orderId: order.id, paymentId: payment.id, userId: order.userId, amount, reason: "CUSTOMER_CANCELLATION", description: reason, status: "APPROVED", reviewedById: actor.id, reviewedAt: new Date(), adminNotes: "Automatic refund on cancellation" },
  });
  await event(tx, refund.id, "APPROVED", "Automatically approved: order cancelled before dispatch", actor.id);
  await executeRefund(tx, refund, actor);
  return refund.id;
}

export const reviewSchema = z.object({
  decision: z.enum(["UNDER_REVIEW", "APPROVE", "REJECT"]),
  note: z.string().trim().max(1000).optional(),
});

export async function reviewRefund(actor: Actor, refundId: string, input: unknown, meta: Meta) {
  const data = parse(reviewSchema, input);
  if (data.decision === "REJECT" && !data.note) throw validationError({ note: "Explain why the refund is rejected" });
  return prisma.$transaction(async (tx) => {
    const refund = await tx.refund.findUnique({ where: { id: refundId }, include: { order: true } });
    if (!refund) throw notFound("Refund");
    const allowedFrom: Record<string, RefundStatus[]> = {
      UNDER_REVIEW: ["REQUESTED"],
      APPROVE: ["REQUESTED", "UNDER_REVIEW", "FAILED"],
      REJECT: ["REQUESTED", "UNDER_REVIEW"],
    };
    if (!allowedFrom[data.decision].includes(refund.status)) {
      throw unprocessable(`A ${refund.status.toLowerCase().replace("_", " ")} refund can't be ${data.decision === "APPROVE" ? "approved" : data.decision === "REJECT" ? "rejected" : "moved to review"}`, "INVALID_REFUND_TRANSITION");
    }
    const notes = [refund.adminNotes, data.note ? `${new Date().toISOString().slice(0, 16).replace("T", " ")} — ${data.note}` : null].filter(Boolean).join("\n");
    const claimed = await tx.refund.updateMany({
      where: { id: refund.id, status: refund.status },
      data: {
        status: data.decision === "UNDER_REVIEW" ? "UNDER_REVIEW" : data.decision === "APPROVE" ? "APPROVED" : "REJECTED",
        adminNotes: notes || null,
        reviewedById: actor.id,
        reviewedAt: new Date(),
      },
    });
    if (claimed.count === 0) throw conflict("This refund was updated by someone else. Refresh and try again.", "REFUND_STATE_CHANGED");
    const fresh = await tx.refund.findUniqueOrThrow({ where: { id: refund.id } });
    await audit({ actor, action: `admin.refund_${data.decision.toLowerCase()}`, entityType: "Refund", entityId: refund.id, metadata: { reference: refund.reference, amount: refund.amount, note: data.note }, ...meta }, tx);

    if (data.decision === "UNDER_REVIEW") {
      await event(tx, refund.id, "UNDER_REVIEW", data.note, actor.id);
      return fresh;
    }
    if (data.decision === "REJECT") {
      await event(tx, refund.id, "REJECTED", data.note, actor.id);
      const back = await statusBeforeRefund(tx, refund.orderId);
      if (refund.order.status === "REFUND_REQUESTED") {
        await tx.order.update({ where: { id: refund.orderId }, data: { status: back } });
        await addHistory(tx, refund.orderId, back, `Refund ${refund.reference} rejected`, actor.id);
      }
      await notify({ userId: refund.userId, type: "REFUND_REJECTED", title: "Refund request declined", body: `Your refund request for order ${refund.order.reference} was declined: ${data.note}`, link: `/account/refunds/${refund.id}` }, tx);
      return fresh;
    }
    await event(tx, refund.id, "APPROVED", data.note, actor.id);
    await notify({ userId: refund.userId, type: "REFUND_APPROVED", title: "Refund approved", body: `Your refund of ₦${refund.amount.toLocaleString("en-NG")} for order ${refund.order.reference} was approved and is being processed.`, link: `/account/refunds/${refund.id}` }, tx);
    return executeRefund(tx, fresh, actor);
  });
}

export const refundFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["REQUESTED", "UNDER_REVIEW", "APPROVED", "REJECTED", "PROCESSING", "COMPLETED", "FAILED"]).optional(),
  reason: z.enum(Object.keys(REFUND_REASON_LABELS) as [RefundReason, ...RefundReason[]]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listRefunds(filter: Record<string, unknown>, scope: { userId?: string }) {
  const f = parse(refundFilterSchema, filter);
  const where: Prisma.RefundWhereInput = {
    ...(scope.userId ? { userId: scope.userId } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.reason ? { reason: f.reason } : {}),
    ...(f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" } }, { order: { reference: { contains: f.q, mode: "insensitive" } } }, ...(scope.userId ? [] : [{ user: { email: { contains: f.q, mode: "insensitive" as const } } }])] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.refund.findMany({
      where,
      include: { order: { select: { id: true, reference: true } }, user: { select: { id: true, firstName: true, lastName: true, email: true } }, orderItem: { select: { productName: true } }, payment: { select: { reference: true, method: true } } },
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
    }),
    prisma.refund.count({ where }),
  ]);
  return { items, total, page: f.page, pageSize: f.pageSize };
}

export async function getRefund(id: string, scope: { userId?: string }) {
  const r = await prisma.refund.findFirst({
    where: { OR: [{ id }, { reference: id }], ...(scope.userId ? { userId: scope.userId } : {}) },
    include: {
      order: { select: { id: true, reference: true, status: true, total: true, paymentStatus: true } },
      orderItem: { select: { productName: true, quantity: true, unitPrice: true, imageUrl: true } },
      payment: { select: { reference: true, method: true, amount: true, refundedAmount: true, status: true } },
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      reviewedBy: { select: { firstName: true, lastName: true } },
      events: { orderBy: { createdAt: "asc" }, include: { actor: { select: { firstName: true, lastName: true, role: { select: { name: true } } } } } },
    },
  });
  if (!r) throw notFound("Refund");
  if (scope.userId) return { ...r, adminNotes: null };
  return r;
}

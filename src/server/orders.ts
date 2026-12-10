import "server-only";
import type { DeliveryMethod, Order, OrderStatus, Payment, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { AppError, conflict, forbidden, notFound, unprocessable, validationError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { newOrderRef } from "@/lib/ids";
import { parse } from "@/lib/validation";
import { getCartView, type CartView } from "./cart";
import { checkDiscount, computeTotals, pricingContext } from "./pricing";
import { commitSale, releaseStock, reserveStock, restock } from "./inventory";
import { notify } from "./notifications";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  AWAITING_PAYMENT: "Awaiting payment",
  PAYMENT_PENDING: "Payment pending",
  CONFIRMED: "Confirmed",
  PROCESSING: "Processing",
  READY_FOR_DISPATCH: "Ready for dispatch",
  SHIPPED: "Shipped",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
  REFUND_REQUESTED: "Refund requested",
  REFUNDED: "Refunded",
};

/** Fulfilment transitions an administrator may make. Payment-driven states are set by the payment engine only. */
export const ADMIN_TRANSITIONS: Partial<Record<OrderStatus, OrderStatus[]>> = {
  CONFIRMED: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["READY_FOR_DISPATCH", "CANCELLED"],
  READY_FOR_DISPATCH: ["SHIPPED", "CANCELLED"],
  SHIPPED: ["OUT_FOR_DELIVERY", "DELIVERED"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  AWAITING_PAYMENT: ["CANCELLED"],
  PAYMENT_PENDING: ["CANCELLED"],
};

/** Transitions for a specific order: pickup orders are collected at the hub, so they skip shipping. */
export function adminTransitionsFor(order: Pick<Order, "status" | "deliveryMethod">): OrderStatus[] {
  if (order.deliveryMethod === "PICKUP" && order.status === "READY_FOR_DISPATCH") return ["DELIVERED", "CANCELLED"];
  return ADMIN_TRANSITIONS[order.status] ?? [];
}

const PAID_ACTIVE: OrderStatus[] = ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "REFUND_REQUESTED"];

export async function addHistory(tx: Tx, orderId: string, status: OrderStatus, note?: string, actorId?: string | null) {
  await tx.orderStatusHistory.create({ data: { orderId, status, note, actorId: actorId ?? undefined } });
}

const lines = (items: { productId: string; quantity: number; productName?: string }[]) =>
  items.map((i) => ({ productId: i.productId, quantity: i.quantity, name: i.productName }));

// ───────────── Checkout ─────────────

export const checkoutSchema = z.object({
  addressId: z.string().optional().nullable(),
  deliveryMethod: z.enum(["STANDARD", "EXPRESS", "PICKUP"], { error: "Choose a delivery method" }),
  discountCode: z.string().trim().max(24).optional().nullable(),
  paymentMethod: z.enum(["CARD", "BANK_TRANSFER", "USSD", "WALLET"], { error: "Choose a payment method" }).optional(),
  note: z.string().trim().max(300).optional().nullable(),
});

export const placeOrderSchema = checkoutSchema.extend({
  idempotencyKey: z.string().min(8).max(100),
  /** The total the customer saw on the review screen. Protects against silent price changes. */
  expectedTotal: z.coerce.number().int().min(0),
  paymentMethod: z.enum(["CARD", "BANK_TRANSFER", "USSD", "WALLET"], { error: "Choose a payment method" }),
});

async function buildQuote(userId: string, input: z.output<typeof checkoutSchema>) {
  const { delivery, vatRate, commerce } = await pricingContext();
  const deliveryMethod = input.deliveryMethod as DeliveryMethod;
  if (!delivery[deliveryMethod].enabled) throw validationError({ deliveryMethod: "This delivery method is currently unavailable" });
  const cart: CartView = await getCartView({ userId }, { deliveryMethod });
  if (cart.items.length === 0) throw unprocessable("Your cart is empty", "CART_EMPTY");
  if (cart.issues.length) throw conflict("Some items in your cart need attention before checkout", "CART_ITEMS_UNAVAILABLE", { issues: cart.issues });

  let address: Prisma.JsonObject | null = null;
  if (deliveryMethod === "PICKUP") {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
    address = { type: "PICKUP", recipientName: `${user.firstName} ${user.lastName}`, phone: user.phone ?? "", location: delivery.PICKUP.pickupLocation };
  } else {
    if (!input.addressId) throw validationError({ addressId: "Choose a delivery address" });
    const a = await prisma.address.findFirst({ where: { id: input.addressId, userId } });
    if (!a) throw validationError({ addressId: "Choose a delivery address" });
    address = { type: "DELIVERY", recipientName: a.recipientName, phone: a.phone, street: a.street, city: a.city, state: a.state, country: a.country, postalCode: a.postalCode, addressType: a.addressType };
  }

  const priced = cart.items.map((i) => ({ productId: i.productId, categoryId: i.categoryId, unitPrice: i.unitPrice, quantity: i.quantity }));
  const code = input.discountCode ?? cart.discountCode;
  let discount: { id: string; code: string; amount: number } | null = null;
  let discountError: string | null = null;
  if (code) {
    const res = await checkDiscount(code, priced, userId);
    if (res.ok) discount = { id: res.discount.id, code: res.discount.code, amount: res.amount };
    else discountError = res.reason;
  }
  const totals = computeTotals({ lines: priced, discount: discount?.amount ?? 0, deliveryMethod, delivery, vatRate });
  const opt = delivery[deliveryMethod];
  const estimatedDelivery = new Date(Date.now() + opt.maxDays * 86400_000);
  return { cart, address, discount, discountError, totals, deliveryMethod, estimatedDelivery, deliveryOption: opt, commerce };
}

export async function checkoutPreview(userId: string, input: unknown) {
  const data = parse(checkoutSchema, input);
  const q = await buildQuote(userId, data);
  let wallet: { balance: number; sufficient: boolean } | null = null;
  const w = await prisma.wallet.findUnique({ where: { userId } });
  if (w) wallet = { balance: w.balance, sufficient: w.balance >= q.totals.total };
  return {
    items: q.cart.items,
    address: q.address,
    deliveryMethod: q.deliveryMethod,
    deliveryOption: q.deliveryOption,
    estimatedDelivery: q.estimatedDelivery,
    discount: q.discount,
    discountError: q.discountError,
    totals: q.totals,
    wallet,
  };
}

/**
 * Creates the order, reserves stock and records discount usage in one transaction. Idempotent per
 * (user, idempotencyKey): a double-clicked "Place order" returns the same order instead of a second one.
 */
export async function placeOrder(userId: string, input: unknown, meta: Meta) {
  const data = parse(placeOrderSchema, input);
  const prior = await prisma.order.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: data.idempotencyKey } } });
  if (prior) return { order: prior, duplicate: true };

  const q = await buildQuote(userId, data);
  if (data.discountCode && q.discountError) throw new AppError(422, "DISCOUNT_INVALID", q.discountError, { fields: { discountCode: q.discountError } });
  if (q.totals.total !== data.expectedTotal) {
    throw conflict("Prices or availability changed since you reviewed your order. Please review the updated total.", "PRICE_CHANGED", { totals: q.totals });
  }
  if (data.paymentMethod === "WALLET") {
    const w = await prisma.wallet.findUnique({ where: { userId } });
    if (!w || w.balance < q.totals.total) {
      throw new AppError(422, "INSUFFICIENT_WALLET_BALANCE", "Your wallet balance is too low for this order. Fund your wallet or choose another method.", {
        fields: { paymentMethod: "Insufficient wallet balance" },
        balance: w?.balance ?? 0,
      });
    }
  }
  const reference = newOrderRef();
  const paymentWindow = q.commerce.paymentWindowMinutes;
  try {
    const order = await prisma.$transaction(async (tx) => {
      const o = await tx.order.create({
        data: {
          reference,
          userId,
          status: "AWAITING_PAYMENT",
          paymentStatus: "UNPAID",
          subtotal: q.totals.subtotal,
          discountAmount: q.totals.discount,
          deliveryFee: q.totals.deliveryFee,
          tax: q.totals.tax,
          total: q.totals.total,
          discountId: q.discount?.id,
          discountCode: q.discount?.code,
          deliveryMethod: q.deliveryMethod,
          shippingAddress: q.address!,
          estimatedDelivery: q.estimatedDelivery,
          idempotencyKey: data.idempotencyKey,
          customerNote: data.note || null,
          paymentExpiresAt: new Date(Date.now() + paymentWindow * 60_000),
          items: {
            create: q.cart.items.map((i) => ({
              productId: i.productId,
              productName: i.name,
              sku: i.sku,
              imageUrl: i.image,
              unitPrice: i.unitPrice,
              quantity: i.quantity,
              lineTotal: i.lineTotal,
            })),
          },
        },
      });
      await reserveStock(tx, q.cart.items.map((i) => ({ productId: i.productId, quantity: i.quantity, name: i.name })), reference);
      if (q.discount) {
        // Re-check the usage limit inside the transaction so concurrent orders can't overspend a code.
        const bumped = await tx.$executeRaw`UPDATE "Discount" SET "usedCount" = "usedCount" + 1 WHERE id = ${q.discount.id} AND ("usageLimit" IS NULL OR "usedCount" < "usageLimit")`;
        if (bumped === 0) throw new AppError(422, "DISCOUNT_EXHAUSTED", "This discount code has just reached its usage limit");
        await tx.discountUsage.create({ data: { discountId: q.discount.id, userId, orderId: o.id, amount: q.discount.amount } });
      }
      await addHistory(tx, o.id, "AWAITING_PAYMENT", "Order placed");
      // Purchased lines leave the cart; saved-for-later items stay.
      if (q.cart.id) {
        await tx.cartItem.deleteMany({ where: { cartId: q.cart.id, productId: { in: q.cart.items.map((i) => i.productId) }, savedForLater: false } });
        await tx.cart.update({ where: { id: q.cart.id }, data: { discountCode: null } });
      }
      await audit({ actor: { id: userId, role: "CUSTOMER" }, action: "order.created", entityType: "Order", entityId: o.id, metadata: { reference, total: o.total, items: q.cart.items.length, deliveryMethod: o.deliveryMethod, paymentMethod: data.paymentMethod }, ...meta }, tx);
      await notify({ userId, type: "ORDER_PLACED", title: `Order ${reference} placed`, body: `Complete payment within ${paymentWindow} minutes to confirm your order.`, link: `/account/orders/${o.id}` }, tx);
      return o;
    });
    return { order, duplicate: false };
  } catch (err) {
    // Two simultaneous submissions with the same key: return the winner.
    if (err instanceof Error && "code" in err && (err as { code?: string }).code === "P2002") {
      const winner = await prisma.order.findUnique({ where: { userId_idempotencyKey: { userId, idempotencyKey: data.idempotencyKey } } });
      if (winner) return { order: winner, duplicate: true };
    }
    throw err;
  }
}

// ───────────── Payment-driven transitions (called by the payment engine inside its transaction) ─────────────

export type SuccessOutcome = "CONFIRMED" | "DUPLICATE" | "ORDER_CLOSED";

/** Applies a successful payment. Returns DUPLICATE/ORDER_CLOSED when the payment must be reversed instead. */
export async function applyPaymentSuccess(tx: Tx, payment: Payment): Promise<SuccessOutcome> {
  const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId! }, include: { items: true } });
  if (order.paymentStatus === "PAID" || order.paymentStatus === "PARTIALLY_REFUNDED" || order.paymentStatus === "REFUNDED") return "DUPLICATE";
  if (order.status === "CANCELLED") return "ORDER_CLOSED";
  const updated = await tx.order.updateMany({
    where: { id: order.id, paymentStatus: { notIn: ["PAID", "PARTIALLY_REFUNDED", "REFUNDED"] }, status: { in: ["AWAITING_PAYMENT", "PAYMENT_PENDING"] } },
    data: { status: "CONFIRMED", paymentStatus: "PAID", paidAt: new Date(), inventoryReserved: false },
  });
  if (updated.count === 0) return "DUPLICATE";
  await commitSale(tx, lines(order.items), order.reference);
  await addHistory(tx, order.id, "CONFIRMED", `Payment ${payment.reference} received`);
  await notify({ userId: order.userId, type: "PAYMENT_SUCCESSFUL", title: "Payment successful", body: `We received ₦${payment.amount.toLocaleString("en-NG")} for order ${order.reference}.`, link: `/account/transactions/${payment.reference}` }, tx);
  await notify({ userId: order.userId, type: "ORDER_CONFIRMED", title: `Order ${order.reference} confirmed`, body: "Your order is confirmed and will be prepared for delivery.", link: `/account/orders/${order.id}` }, tx);
  return "CONFIRMED";
}

export async function applyPaymentPending(tx: Tx, payment: Payment) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId! } });
  if (order.status !== "AWAITING_PAYMENT" && order.status !== "PAYMENT_PENDING") return;
  await tx.order.update({ where: { id: order.id }, data: { status: "PAYMENT_PENDING", paymentStatus: "PENDING" } });
  if (order.status !== "PAYMENT_PENDING") await addHistory(tx, order.id, "PAYMENT_PENDING", `Awaiting confirmation of ${payment.reference}`);
  await notify({ userId: order.userId, type: "PAYMENT_PENDING", title: "Payment pending", body: `We're waiting for confirmation of your payment for order ${order.reference}.`, link: `/checkout/pay/${order.id}` }, tx);
}

export async function applyPaymentFailure(tx: Tx, payment: Payment, notifyCustomer = true) {
  const order = await tx.order.findUniqueOrThrow({ where: { id: payment.orderId! } });
  if (order.paymentStatus === "PAID" || !["AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(order.status)) return;
  const otherActive = await tx.payment.count({ where: { orderId: order.id, id: { not: payment.id }, status: { in: ["PENDING", "PROCESSING"] } } });
  if (otherActive > 0) return;
  await tx.order.update({ where: { id: order.id }, data: { status: "AWAITING_PAYMENT", paymentStatus: payment.status === "CANCELLED" ? "UNPAID" : "FAILED" } });
  if (order.status === "PAYMENT_PENDING") await addHistory(tx, order.id, "AWAITING_PAYMENT", `Payment ${payment.reference} ${payment.status.toLowerCase()}`);
  if (notifyCustomer && payment.status === "FAILED") {
    await notify({ userId: order.userId, type: "PAYMENT_FAILED", title: "Payment failed", body: `${payment.failureReason ?? "Your payment could not be completed."} You can retry before ${order.paymentExpiresAt?.toLocaleTimeString("en-NG", { hour: "2-digit", minute: "2-digit" }) ?? "the order expires"}.`, link: `/checkout/pay/${order.id}` }, tx);
  }
}

// ───────────── Cancellation & expiry ─────────────

async function releaseUnpaid(tx: Tx, order: Order & { items: { productId: string; quantity: number; productName: string }[] }, reason: string) {
  if (order.inventoryReserved) {
    await releaseStock(tx, lines(order.items), order.reference, reason);
    await tx.order.update({ where: { id: order.id }, data: { inventoryReserved: false } });
  }
  const usage = await tx.discountUsage.findUnique({ where: { orderId: order.id } });
  if (usage) {
    await tx.discountUsage.delete({ where: { id: usage.id } });
    await tx.discount.update({ where: { id: usage.discountId }, data: { usedCount: { decrement: 1 } } });
  }
  await tx.payment.updateMany({
    where: { orderId: order.id, status: { in: ["INITIATED", "PENDING"] } },
    data: { status: "CANCELLED", failureCode: "ORDER_CANCELLED", failureReason: "Order was cancelled", completedAt: new Date() },
  });
}

/**
 * Cancels an order. Unpaid orders release their reservation. Paid orders are refunded in full to the
 * original payment method and the items are restocked.
 */
export async function cancelOrder(actor: Actor, orderId: string, reason: string, meta: Meta, opts: { asStaff?: boolean } = {}) {
  const { commerce } = await pricingContext();
  const result = await prisma.$transaction(async (tx) => {
    const order = await tx.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw notFound("Order");
    if (!opts.asStaff && order.userId !== actor.id) throw notFound("Order");
    if (order.status === "CANCELLED") throw unprocessable("This order is already cancelled", "ALREADY_CANCELLED");
    const allowed = opts.asStaff ? (ADMIN_TRANSITIONS[order.status] ?? []).includes("CANCELLED") : commerce.cancellableStatuses.includes(order.status);
    if (!allowed) {
      if (!opts.asStaff && order.status === "PROCESSING") throw unprocessable("This order is being prepared. Request a cancellation instead.", "CANCELLATION_REQUIRES_APPROVAL");
      throw unprocessable(`Orders that are ${ORDER_STATUS_LABELS[order.status].toLowerCase()} can't be cancelled`, "ORDER_NOT_CANCELLABLE");
    }
    // Customers may cancel PROCESSING orders only through an approved request.
    if (!opts.asStaff && order.status === "PROCESSING") throw unprocessable("This order is being prepared. Request a cancellation instead.", "CANCELLATION_REQUIRES_APPROVAL");

    const changed = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: reason, cancellationRequestedAt: null },
    });
    if (changed.count === 0) throw conflict("The order changed while cancelling. Refresh and try again.", "ORDER_STATE_CHANGED");
    await addHistory(tx, order.id, "CANCELLED", reason, actor.id);

    let refundId: string | null = null;
    if (order.paymentStatus === "PAID") {
      await restock(tx, lines(order.items), order.reference, "Order cancelled", actor.id);
      const { refundPaidOrderOnCancellation } = await import("./refunds");
      refundId = await refundPaidOrderOnCancellation(tx, order, actor, reason);
    } else {
      await releaseUnpaid(tx, order, "Order cancelled");
    }
    await audit({ actor, action: opts.asStaff ? "admin.order_cancelled" : "order.cancelled", entityType: "Order", entityId: order.id, metadata: { reference: order.reference, reason, wasPaid: order.paymentStatus === "PAID", refundId }, ...meta }, tx);
    await notify({ userId: order.userId, type: "ORDER_CANCELLED", title: `Order ${order.reference} cancelled`, body: order.paymentStatus === "PAID" ? `Your order was cancelled and ₦${order.total.toLocaleString("en-NG")} has been refunded.` : "Your order was cancelled.", link: `/account/orders/${order.id}` }, tx);
    return { orderId: order.id, refundId };
  });
  return result;
}

export async function requestCancellation(actor: Actor, orderId: string, reason: string, meta: Meta) {
  const order = await prisma.order.findFirst({ where: { id: orderId, userId: actor.id } });
  if (!order) throw notFound("Order");
  if (order.status !== "PROCESSING") throw unprocessable("Cancellation requests are only needed for orders being processed", "CANCELLATION_REQUEST_NOT_NEEDED");
  if (order.cancellationRequestedAt) throw conflict("A cancellation request is already pending for this order", "CANCELLATION_PENDING");
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { cancellationRequestedAt: new Date(), cancellationRequestReason: reason } });
    await addHistory(tx, orderId, "PROCESSING", `Customer requested cancellation: ${reason}`, actor.id);
    await audit({ actor, action: "order.cancellation_requested", entityType: "Order", entityId: orderId, metadata: { reference: order.reference, reason }, ...meta }, tx);
  });
  return { requested: true };
}

export async function decideCancellation(actor: Actor, orderId: string, approve: boolean, note: string | undefined, meta: Meta) {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Order");
  if (!order.cancellationRequestedAt) throw unprocessable("There is no pending cancellation request", "NO_CANCELLATION_REQUEST");
  if (approve) {
    return cancelOrder(actor, orderId, `Cancellation approved${note ? `: ${note}` : ""} (customer reason: ${order.cancellationRequestReason})`, meta, { asStaff: true });
  }
  await prisma.$transaction(async (tx) => {
    await tx.order.update({ where: { id: orderId }, data: { cancellationRequestedAt: null } });
    await addHistory(tx, orderId, order.status, `Cancellation request declined${note ? `: ${note}` : ""}`, actor.id);
    await audit({ actor, action: "admin.cancellation_rejected", entityType: "Order", entityId: orderId, metadata: { reference: order.reference, note }, ...meta }, tx);
    await notify({ userId: order.userId, type: "ORDER_CANCELLED", title: `Cancellation declined for ${order.reference}`, body: note ?? "Your order is already being prepared and will be delivered as planned.", link: `/account/orders/${order.id}` }, tx);
  });
  return { approved: false };
}

/** Cancels unpaid orders whose payment window has passed and releases their stock. */
export async function expireStaleOrders(limit = 50) {
  const stale = await prisma.order.findMany({
    where: { status: { in: ["AWAITING_PAYMENT", "PAYMENT_PENDING"] }, paymentExpiresAt: { lt: new Date() } },
    include: { items: true },
    take: limit,
  });
  let expired = 0;
  for (const order of stale) {
    const activeTransfer = await prisma.payment.findFirst({
      where: { orderId: order.id, status: { in: ["PENDING", "PROCESSING"] }, OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }] },
    });
    if (activeTransfer) continue; // still being confirmed; reconciliation handles it.
    await prisma.$transaction(async (tx) => {
      const res = await tx.order.updateMany({
        where: { id: order.id, status: { in: ["AWAITING_PAYMENT", "PAYMENT_PENDING"] }, paymentStatus: { not: "PAID" } },
        data: { status: "CANCELLED", cancelledAt: new Date(), cancellationReason: "Payment window expired" },
      });
      if (res.count === 0) return;
      await releaseUnpaid(tx, order, "Payment window expired");
      await addHistory(tx, order.id, "CANCELLED", "Payment window expired");
      await notify({ userId: order.userId, type: "ORDER_CANCELLED", title: `Order ${order.reference} expired`, body: "We didn't receive payment in time, so the order was cancelled and the items released.", link: `/account/orders/${order.id}` }, tx);
      expired++;
    });
  }
  return { expired };
}

// ───────────── Administration ─────────────

export const adminStatusSchema = z.object({
  status: z.enum(Object.keys(ORDER_STATUS_LABELS) as [OrderStatus, ...OrderStatus[]]),
  note: z.string().trim().max(300).optional(),
  courier: z.string().trim().max(60).optional(),
  trackingNumber: z.string().trim().max(60).optional(),
});

export async function adminUpdateStatus(actor: Actor, orderId: string, input: unknown, meta: Meta) {
  const data = parse(adminStatusSchema, input);
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw notFound("Order");
  if (data.status === "CANCELLED") return cancelOrder(actor, orderId, data.note || "Cancelled by administrator", meta, { asStaff: true });
  const allowed = adminTransitionsFor(order);
  if (!allowed.includes(data.status)) {
    throw unprocessable(`Can't move an order from ${ORDER_STATUS_LABELS[order.status]} to ${ORDER_STATUS_LABELS[data.status]}`, "INVALID_ORDER_TRANSITION", { allowed });
  }
  if (data.status === "SHIPPED" && order.deliveryMethod !== "PICKUP" && !(data.trackingNumber || order.trackingNumber)) {
    throw validationError({ trackingNumber: "Add a tracking number before marking as shipped" });
  }
  return prisma.$transaction(async (tx) => {
    const res = await tx.order.updateMany({
      where: { id: orderId, status: order.status },
      data: {
        status: data.status,
        courier: data.courier || order.courier,
        trackingNumber: data.trackingNumber || order.trackingNumber,
        ...(data.status === "DELIVERED" ? { deliveredAt: new Date() } : {}),
      },
    });
    if (res.count === 0) throw conflict("The order changed while updating. Refresh and try again.", "ORDER_STATE_CHANGED");
    await addHistory(tx, orderId, data.status, data.note, actor.id);
    await audit({ actor, action: "admin.order_status_changed", entityType: "Order", entityId: orderId, metadata: { reference: order.reference, from: order.status, to: data.status, note: data.note, courier: data.courier, trackingNumber: data.trackingNumber }, ...meta }, tx);
    const msg: Partial<Record<OrderStatus, [Parameters<typeof notify>[0]["type"], string, string]>> = {
      PROCESSING: ["ORDER_CONFIRMED", `Order ${order.reference} is being prepared`, "We're packing your items."],
      SHIPPED: ["ORDER_SHIPPED", `Order ${order.reference} has shipped`, `Your order is on its way${data.courier ? ` with ${data.courier}` : ""}${data.trackingNumber ? ` (tracking ${data.trackingNumber})` : ""}.`],
      OUT_FOR_DELIVERY: ["ORDER_SHIPPED", `Order ${order.reference} is out for delivery`, "Your rider is on the way. Keep your phone close."],
      DELIVERED: ["ORDER_DELIVERED", `Order ${order.reference} delivered`, "Enjoy your purchase! You can now leave a review."],
      READY_FOR_DISPATCH: ["ORDER_CONFIRMED", `Order ${order.reference} is ready`, order.deliveryMethod === "PICKUP" ? "Your order is ready for pickup." : "Your order is packed and ready for dispatch."],
    };
    const m = msg[data.status];
    if (m) await notify({ userId: order.userId, type: m[0], title: m[1], body: m[2], link: `/account/orders/${order.id}` }, tx);
    return tx.order.findUniqueOrThrow({ where: { id: orderId } });
  });
}

// ───────────── Queries ─────────────

const orderListSelect = {
  id: true, reference: true, status: true, paymentStatus: true, total: true, createdAt: true, deliveryMethod: true,
  cancellationRequestedAt: true, paymentExpiresAt: true,
  items: { select: { productName: true, imageUrl: true, quantity: true }, take: 3 },
  _count: { select: { items: true } },
  user: { select: { id: true, firstName: true, lastName: true, email: true } },
} satisfies Prisma.OrderSelect;

export const orderFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(Object.keys(ORDER_STATUS_LABELS) as [OrderStatus, ...OrderStatus[]]).optional(),
  paymentStatus: z.enum(["UNPAID", "PENDING", "PAID", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"]).optional(),
  cancellationRequested: z.enum(["true"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listOrders(filter: Record<string, unknown>, scope: { userId?: string }) {
  const f = parse(orderFilterSchema, filter);
  const where: Prisma.OrderWhereInput = {
    ...(scope.userId ? { userId: scope.userId } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.paymentStatus ? { paymentStatus: f.paymentStatus } : {}),
    ...(f.cancellationRequested ? { cancellationRequestedAt: { not: null } } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    ...(f.q
      ? {
          OR: [
            { reference: { contains: f.q, mode: "insensitive" } },
            { items: { some: { productName: { contains: f.q, mode: "insensitive" } } } },
            ...(scope.userId ? [] : [{ user: { email: { contains: f.q, mode: "insensitive" as const } } }, { user: { lastName: { contains: f.q, mode: "insensitive" as const } } }]),
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.order.findMany({ where, select: orderListSelect, orderBy: { createdAt: "desc" }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    prisma.order.count({ where }),
  ]);
  return { items, total, page: f.page, pageSize: f.pageSize };
}

export async function getOrder(orderIdOrRef: string, scope: { userId?: string }) {
  const order = await prisma.order.findFirst({
    where: { OR: [{ id: orderIdOrRef }, { reference: orderIdOrRef }], ...(scope.userId ? { userId: scope.userId } : {}) },
    include: {
      items: { include: { product: { select: { slug: true, status: true } } } },
      history: { orderBy: { createdAt: "asc" }, include: { actor: { select: { firstName: true, lastName: true, role: { select: { name: true } } } } } },
      payments: { orderBy: { createdAt: "desc" }, select: { id: true, reference: true, method: true, status: true, amount: true, refundedAmount: true, failureReason: true, createdAt: true, completedAt: true, metadata: true, retryOfId: true } },
      refunds: { orderBy: { createdAt: "desc" }, include: { orderItem: { select: { productName: true } } } },
      user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } },
      reviews: { select: { productId: true } },
    },
  });
  if (!order) throw notFound("Order");
  return order;
}

export async function assertOrderOwner(orderId: string, userId: string) {
  const o = await prisma.order.findUnique({ where: { id: orderId }, select: { userId: true } });
  if (!o) throw notFound("Order");
  if (o.userId !== userId) throw forbidden();
}

/** Simulated courier tracking derived from the real order history. */
export function trackingTimeline(order: Pick<Order, "status" | "deliveryMethod" | "courier" | "trackingNumber" | "estimatedDelivery" | "createdAt"> & { history: { status: OrderStatus; createdAt: Date; note: string | null }[] }) {
  const steps: { key: OrderStatus; label: string }[] =
    order.deliveryMethod === "PICKUP"
      ? [
          { key: "CONFIRMED", label: "Order confirmed" },
          { key: "PROCESSING", label: "Preparing your order" },
          { key: "READY_FOR_DISPATCH", label: "Ready for pickup" },
          { key: "DELIVERED", label: "Picked up" },
        ]
      : [
          { key: "CONFIRMED", label: "Order confirmed" },
          { key: "PROCESSING", label: "Preparing your order" },
          { key: "READY_FOR_DISPATCH", label: "Packed & ready for dispatch" },
          { key: "SHIPPED", label: "Shipped" },
          { key: "OUT_FOR_DELIVERY", label: "Out for delivery" },
          { key: "DELIVERED", label: "Delivered" },
        ];
  const reached = new Map(order.history.map((h) => [h.status, h.createdAt]));
  const currentIdx = steps.findIndex((s) => s.key === order.status);
  const lastReached = Math.max(currentIdx, ...steps.map((s, i) => (reached.has(s.key) ? i : -1)));
  return {
    steps: steps.map((s, i) => ({ ...s, at: reached.get(s.key) ?? null, done: i <= lastReached && !["CANCELLED"].includes(order.status), current: i === currentIdx })),
    courier: order.courier,
    trackingNumber: order.trackingNumber,
    estimatedDelivery: order.estimatedDelivery,
    terminal: order.status === "CANCELLED" || order.status === "REFUNDED" ? order.status : null,
    isPaidActive: PAID_ACTIVE.includes(order.status),
  };
}

import "server-only";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { expireStaleOrders, getOrder, trackingTimeline } from "./orders";
import { publicPayment, reconcilePayment } from "./payments";

/** Turns Prisma rows into the same plain-JSON shape the REST API returns (dates as ISO strings). */
export const toClient = <T,>(v: T) => JSON.parse(JSON.stringify(v)) as Jsonified<T>;

export type Jsonified<T> = T extends Date
  ? string
  : T extends (infer U)[]
    ? Jsonified<U>[]
    : T extends object
      ? { [K in keyof T]: Jsonified<T[K]> }
      : T;

/** A customer's order for a page, or the 404 page when it doesn't exist or isn't theirs. */
export async function customerOrder(userId: string, idOrRef: string) {
  await expireStaleOrders();
  try {
    const order = await getOrder(idOrRef, { userId });
    return { ...order, tracking: trackingTimeline(order) };
  } catch (err) {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  }
}

/** The order's in-flight payment, reconciled with the simulated gateway, so a reload resumes it. */
export async function activeOrderPayment(orderId: string) {
  const p = await prisma.payment.findFirst({ where: { orderId, status: { in: ["INITIATED", "PENDING", "PROCESSING"] } }, orderBy: { createdAt: "desc" } });
  if (!p) return null;
  const fresh = await reconcilePayment(p);
  return ["INITIATED", "PENDING", "PROCESSING"].includes(fresh.status) ? publicPayment(fresh) : null;
}

export async function walletBalance(userId: string) {
  const w = await prisma.wallet.findUnique({ where: { userId }, select: { balance: true } });
  return w?.balance ?? 0;
}

/** Number of cart items that were saved before the current sign-in, i.e. a cart restored from a previous visit. */
export async function restoredCartItems(userId: string, sessionId: string) {
  const session = await prisma.session.findUnique({ where: { id: sessionId }, select: { createdAt: true } });
  if (!session) return 0;
  return prisma.cartItem.count({ where: { cart: { userId }, savedForLater: false, createdAt: { lt: session.createdAt } } });
}

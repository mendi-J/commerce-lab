import "server-only";
import type { Payment, PaymentMethod, PaymentStatus, Prisma } from "@prisma/client";
import { randomInt } from "crypto";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { AppError, conflict, notFound, unprocessable, validationError } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { newPaymentRef, newWalletTxRef } from "@/lib/ids";
import { log } from "@/lib/logger";
import { parse } from "@/lib/validation";
import {
  CARD_FAILURES, USSD_BANKS, USSD_PINS, cardBrand, cardOutcome, luhnValid, type TransferOutcome,
} from "@/lib/payment-sim";
import { applyPaymentFailure, applyPaymentPending, applyPaymentSuccess, expireStaleOrders } from "./orders";
import { notify } from "./notifications";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

// ───────────── State machine ─────────────

export const PAYMENT_TRANSITIONS: Record<PaymentStatus, PaymentStatus[]> = {
  INITIATED: ["PENDING", "PROCESSING", "SUCCESSFUL", "FAILED", "CANCELLED"],
  PENDING: ["PROCESSING", "SUCCESSFUL", "FAILED", "CANCELLED"],
  PROCESSING: ["SUCCESSFUL", "FAILED"],
  SUCCESSFUL: ["REFUNDED", "REVERSED"],
  FAILED: [],
  CANCELLED: [],
  REVERSED: [],
  REFUNDED: [],
};

export const canTransition = (from: PaymentStatus, to: PaymentStatus) => PAYMENT_TRANSITIONS[from].includes(to);
export const isTerminal = (s: PaymentStatus) => PAYMENT_TRANSITIONS[s].length === 0;

type TransitionOpts = {
  action: string;
  outcomeCode?: string;
  message?: string;
  request?: Record<string, unknown>;
  durationMs?: number;
  failureCode?: string;
  failureReason?: string;
  metadata?: Record<string, unknown>;
  actor?: Actor | null;
};

/**
 * Moves a payment between states with optimistic concurrency: the update only applies if the payment
 * is still in the state we read, so two racing requests can never both complete the same payment.
 * Every transition is recorded as a PaymentAttempt and in the audit log.
 */
export async function transition(tx: Tx, payment: Payment, to: PaymentStatus, o: TransitionOpts): Promise<Payment> {
  if (!canTransition(payment.status, to)) {
    throw conflict(`Payment ${payment.reference} is ${payment.status.toLowerCase()} and can't become ${to.toLowerCase()}`, "INVALID_PAYMENT_TRANSITION", { from: payment.status, to });
  }
  const done = ["SUCCESSFUL", "FAILED", "CANCELLED", "REVERSED", "REFUNDED"].includes(to);
  const res = await tx.payment.updateMany({
    where: { id: payment.id, status: payment.status },
    data: {
      status: to,
      ...(o.failureCode ? { failureCode: o.failureCode, failureReason: o.failureReason } : {}),
      ...(o.metadata ? { metadata: { ...(payment.metadata as object), ...o.metadata } as Prisma.InputJsonObject } : {}),
      ...(done && !payment.completedAt ? { completedAt: new Date() } : {}),
    },
  });
  if (res.count === 0) throw conflict("This payment was updated by another request", "PAYMENT_STATE_CHANGED");
  const attempts = await tx.paymentAttempt.count({ where: { paymentId: payment.id } });
  await tx.paymentAttempt.create({
    data: {
      paymentId: payment.id,
      attemptNumber: attempts + 1,
      action: o.action,
      fromStatus: payment.status,
      toStatus: to,
      outcomeCode: o.outcomeCode ?? o.failureCode,
      message: o.message ?? o.failureReason,
      request: (o.request ?? {}) as object,
      durationMs: o.durationMs,
    },
  });
  await audit({
    actor: o.actor ?? { id: payment.userId, role: "CUSTOMER" },
    action: "payment.status_changed",
    entityType: "Payment",
    entityId: payment.id,
    result: to === "FAILED" ? "FAILURE" : "SUCCESS",
    metadata: { reference: payment.reference, from: payment.status, to, action: o.action, code: o.outcomeCode ?? o.failureCode },
  }, tx);
  return tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
}

// ───────────── Wallet ledger ─────────────

export async function creditWallet(tx: Tx, userId: string, amount: number, category: "FUNDING" | "REFUND" | "REVERSAL" | "ADJUSTMENT", description: string, paymentId?: string) {
  const rows = await tx.$queryRaw<{ id: string; balance: number }[]>`
    UPDATE "Wallet" SET "balance" = "balance" + ${amount}, "updatedAt" = now() WHERE "userId" = ${userId} RETURNING id, "balance"`;
  if (!rows[0]) throw notFound("Wallet");
  return tx.walletTransaction.create({
    data: { walletId: rows[0].id, type: "CREDIT", category, amount, balanceBefore: rows[0].balance - amount, balanceAfter: rows[0].balance, reference: newWalletTxRef(), paymentId, description },
  });
}

/** Debits only if the balance covers the amount (single conditional UPDATE, so no overdraft under concurrency). */
async function debitWallet(tx: Tx, userId: string, amount: number, description: string, paymentId: string) {
  const rows = await tx.$queryRaw<{ id: string; balance: number }[]>`
    UPDATE "Wallet" SET "balance" = "balance" - ${amount}, "updatedAt" = now()
    WHERE "userId" = ${userId} AND "isActive" = true AND "balance" >= ${amount} RETURNING id, "balance"`;
  if (!rows[0]) return null;
  return tx.walletTransaction.create({
    data: { walletId: rows[0].id, type: "DEBIT", category: "PAYMENT", amount, balanceBefore: rows[0].balance + amount, balanceAfter: rows[0].balance, reference: newWalletTxRef(), paymentId, description },
  });
}

// ───────────── Outcomes ─────────────

/** Marks a payment successful and applies it to the order or wallet. Reverses duplicates and late payments. */
async function completeSuccess(tx: Tx, payment: Payment, o: TransitionOpts) {
  const ok = await transition(tx, payment, "SUCCESSFUL", { ...o, outcomeCode: o.outcomeCode ?? "APPROVED" });
  if (ok.purpose === "WALLET_FUNDING") {
    await creditWallet(tx, ok.userId, ok.amount, "FUNDING", `Wallet funding via ${ok.method.replace("_", " ").toLowerCase()}`, ok.id);
    await notify({ userId: ok.userId, type: "PAYMENT_SUCCESSFUL", title: "Wallet funded", body: `₦${ok.amount.toLocaleString("en-NG")} was added to your wallet.`, link: "/account/wallet" }, tx);
    return ok;
  }
  const outcome = await applyPaymentSuccess(tx, ok);
  if (outcome === "CONFIRMED") return ok;
  // The order was already paid (duplicate) or closed (late payment): return the money automatically.
  const reason = outcome === "DUPLICATE" ? "Duplicate payment for an order that was already paid" : "Payment arrived after the order was cancelled";
  const reversed = await transition(tx, ok, "REVERSED", { action: "auto_reversal", outcomeCode: outcome === "DUPLICATE" ? "DUPLICATE_PAYMENT" : "ORDER_CLOSED", message: reason, failureCode: outcome === "DUPLICATE" ? "DUPLICATE_PAYMENT" : "ORDER_CLOSED", failureReason: reason });
  if (ok.method === "WALLET") await creditWallet(tx, ok.userId, ok.amount, "REVERSAL", `Reversal of ${ok.reference}: ${reason}`, ok.id);
  await notify({ userId: ok.userId, type: "PAYMENT_FAILED", title: "Payment reversed", body: `${reason}. ₦${ok.amount.toLocaleString("en-NG")} has been returned${ok.method === "WALLET" ? " to your wallet" : " to your account"}.`, link: `/account/transactions/${ok.reference}` }, tx);
  return reversed;
}

async function completeFailure(tx: Tx, payment: Payment, o: TransitionOpts & { failureCode: string; failureReason: string }) {
  const failed = await transition(tx, payment, "FAILED", o);
  if (failed.purpose === "ORDER") await applyPaymentFailure(tx, failed);
  else await notify({ userId: failed.userId, type: "PAYMENT_FAILED", title: "Wallet funding failed", body: o.failureReason, link: "/account/wallet" }, tx);
  return failed;
}

async function cancelPaymentTx(tx: Tx, payment: Payment, o: TransitionOpts) {
  const c = await transition(tx, payment, "CANCELLED", { ...o, failureCode: o.failureCode ?? "CANCELLED", failureReason: o.failureReason ?? "Payment was cancelled" });
  if (c.purpose === "ORDER") await applyPaymentFailure(tx, c, false);
  return c;
}

// ───────────── Initiation ─────────────

export const initiateSchema = z.object({
  orderId: z.string().min(1).optional(),
  purpose: z.enum(["ORDER", "WALLET_FUNDING"]).default("ORDER"),
  amount: z.coerce.number().int().min(100, "Minimum funding amount is ₦100").max(5_000_000, "Maximum funding amount is ₦5,000,000").optional(),
  method: z.enum(["CARD", "BANK_TRANSFER", "USSD", "WALLET"], { error: "Choose a payment method" }),
  idempotencyKey: z.string().min(8).max(100),
  bankCode: z.string().optional(),
});

function virtualAccount(reference: string) {
  const banks = ["Wema Bank (Simulated)", "Providus Bank (Simulated)", "Moniepoint MFB (Simulated)"];
  return {
    bankName: banks[randomInt(banks.length)],
    accountName: `CommerceLab Checkout ${reference.slice(-6)}`,
    accountNumber: `99${String(randomInt(10 ** 8)).padStart(8, "0")}`,
  };
}

/**
 * Starts a payment for an order (or a wallet top-up). Idempotent: the same idempotencyKey returns the
 * original payment. Starting a new payment for an order whose previous attempt failed is a retry and is
 * linked to the earlier attempt.
 */
export async function initiatePayment(userId: string, input: unknown, meta: Meta) {
  const data = parse(initiateSchema, input);
  const existing = await prisma.payment.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
  if (existing) {
    if (existing.userId !== userId || existing.method !== data.method || (data.orderId && existing.orderId !== data.orderId)) {
      throw conflict("This idempotency key was already used for a different payment", "IDEMPOTENCY_KEY_REUSED");
    }
    return { payment: await reconcilePayment(existing), duplicate: true };
  }

  if (data.purpose === "WALLET_FUNDING") {
    if (!data.amount) throw validationError({ amount: "Enter an amount" });
    if (data.method === "WALLET" || data.method === "USSD") throw validationError({ method: "Fund your wallet with a card or bank transfer" });
    return { payment: await createAndStart(userId, { ...data, orderId: undefined, amount: data.amount }, null, meta), duplicate: false };
  }

  if (!data.orderId) throw validationError({ orderId: "Order is required" });
  await expireStaleOrders();
  const order = await prisma.order.findFirst({ where: { id: data.orderId, userId } });
  if (!order) throw notFound("Order");
  if (order.paymentStatus === "PAID") throw conflict("This order has already been paid", "ALREADY_PAID");
  if (!["AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(order.status)) {
    throw unprocessable(order.status === "CANCELLED" ? "This order was cancelled and can no longer be paid" : "This order can't be paid", "ORDER_NOT_PAYABLE");
  }
  const active = await prisma.payment.findMany({ where: { orderId: order.id, status: { in: ["INITIATED", "PENDING", "PROCESSING"] } } });
  if (active.some((p) => p.status === "PROCESSING")) {
    throw conflict("A payment for this order is already being processed. Please wait for the result.", "PAYMENT_IN_PROGRESS");
  }
  // Switching method or starting over supersedes any unfinished attempt (e.g. an unused virtual account).
  for (const p of active) {
    await prisma.$transaction((tx) => cancelPaymentTx(tx, p, { action: "superseded", failureCode: "SUPERSEDED", failureReason: "Replaced by a new payment attempt" }));
  }
  const previous = await prisma.payment.findFirst({ where: { orderId: order.id, status: { in: ["FAILED", "CANCELLED"] } }, orderBy: { createdAt: "desc" } });
  const payment = await createAndStart(userId, { ...data, orderId: order.id, amount: order.total }, previous, meta);
  if (previous) {
    await audit({ actor: { id: userId, role: "CUSTOMER" }, action: "payment.retried", entityType: "Payment", entityId: payment.id, metadata: { reference: payment.reference, retryOf: previous.reference, orderId: order.id }, ...meta });
  }
  return { payment, duplicate: false };
}

async function createAndStart(
  userId: string,
  data: z.output<typeof initiateSchema> & { amount: number },
  retryOf: Payment | null,
  meta: Meta,
) {
  const reference = newPaymentRef();
  let metadata: Record<string, unknown> = {};
  if (data.method === "USSD") {
    const bank = USSD_BANKS.find((b) => b.code === data.bankCode);
    if (!bank) throw validationError({ bankCode: "Choose your bank" });
    metadata = { bankCode: bank.code, bankName: bank.name, ussdCode: `${bank.prefix}*000*${data.amount}*${reference.slice(-6)}#` };
  }
  try {
    return await prisma.$transaction(async (tx) => {
      let p = await tx.payment.create({
        data: {
          reference,
          userId,
          orderId: data.orderId,
          purpose: data.purpose,
          method: data.method,
          amount: data.amount,
          idempotencyKey: data.idempotencyKey,
          retryOfId: retryOf?.id,
          metadata: metadata as object,
        },
      });
      await tx.paymentAttempt.create({ data: { paymentId: p.id, attemptNumber: 1, action: "initiate", fromStatus: "INITIATED", toStatus: "INITIATED", message: retryOf ? `Retry of ${retryOf.reference}` : "Payment initiated", request: { method: data.method, purpose: data.purpose } } });
      await audit({ actor: { id: userId, role: "CUSTOMER" }, action: "payment.initiated", entityType: "Payment", entityId: p.id, metadata: { reference, method: data.method, amount: data.amount, orderId: data.orderId, retryOf: retryOf?.reference }, ...meta }, tx);

      if (data.method === "BANK_TRANSFER") {
        const order = data.orderId ? await tx.order.findUnique({ where: { id: data.orderId } }) : null;
        const expiresAt = new Date(Math.min(Date.now() + 30 * 60_000, order?.paymentExpiresAt?.getTime() ?? Infinity));
        await tx.payment.update({ where: { id: p.id }, data: { expiresAt } });
        p = await transition(tx, { ...p, expiresAt }, "PENDING", { action: "virtual_account_issued", message: "Awaiting bank transfer", metadata: { ...virtualAccount(reference), expiresAt: expiresAt.toISOString() } });
        if (p.purpose === "ORDER") await applyPaymentPending(tx, p);
      } else if (data.method === "USSD") {
        const expiresAt = new Date(Date.now() + 10 * 60_000);
        await tx.payment.update({ where: { id: p.id }, data: { expiresAt } });
        p = await transition(tx, { ...p, expiresAt }, "PENDING", { action: "ussd_code_issued", message: `Dial ${metadata.ussdCode}` });
        if (p.purpose === "ORDER") await applyPaymentPending(tx, p);
      } else if (data.method === "WALLET") {
        const started = Date.now();
        const debit = await debitWallet(tx, userId, data.amount, `Payment for order`, p.id);
        if (!debit) {
          p = await completeFailure(tx, p, { action: "wallet_debit", failureCode: "INSUFFICIENT_BALANCE", failureReason: "Your wallet balance is too low for this payment", durationMs: Date.now() - started });
        } else {
          p = await completeSuccess(tx, p, { action: "wallet_debit", message: `Wallet debited (${debit.reference})`, durationMs: Date.now() - started });
        }
      }
      return p;
    });
  } catch (err) {
    if (err instanceof AppError) throw err;
    if ((err as { code?: string }).code === "P2002") {
      const winner = await prisma.payment.findUnique({ where: { idempotencyKey: data.idempotencyKey } });
      if (winner) return winner;
    }
    throw err;
  }
}

// ───────────── Card ─────────────

export const cardSchema = z.object({
  cardholderName: z.string().trim().min(3, "Enter the name on the card").max(80),
  cardNumber: z.string().transform((v) => v.replace(/\s+/g, "")).refine((v) => /^\d{12,19}$/.test(v), "Card number must be 12-19 digits").refine(luhnValid, "This card number is invalid"),
  expiry: z.string().trim().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, "Use MM/YY"),
  cvv: z.string().trim().regex(/^\d{3,4}$/, "CVV must be 3 or 4 digits"),
});

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Simulated gateway latency; shortened under automated tests. */
const gatewayDelay = (ms: number) => sleep(process.env.PAYMENT_SIM_FAST === "true" ? Math.min(ms, 50) : ms);

export async function submitCard(userId: string, reference: string, input: unknown) {
  const payment = await prisma.payment.findFirst({ where: { reference, userId } });
  if (!payment) throw notFound("Payment");
  if (payment.method !== "CARD") throw unprocessable("This payment isn't a card payment", "WRONG_METHOD");
  // Duplicate submission protection.
  if (payment.status === "PROCESSING") throw conflict("This payment is already being processed. Please wait.", "PAYMENT_IN_PROGRESS");
  if (payment.status !== "INITIATED") return { payment: await reconcilePayment(payment), duplicate: true };

  const card = parse(cardSchema, input);
  const [mm, yy] = card.expiry.split("/").map(Number);
  const endOfMonth = new Date(2000 + yy, mm, 1);
  if (endOfMonth.getTime() <= Date.now()) throw validationError({ expiry: "This card has expired" });

  const safe = { brand: cardBrand(card.cardNumber), last4: card.cardNumber.slice(-4), expiry: card.expiry, cardholderName: card.cardholderName };
  const started = Date.now();
  const processing = await prisma
    .$transaction((tx) => transition(tx, payment, "PROCESSING", { action: "card_authorise", message: `Authorising ${safe.brand} •••• ${safe.last4}`, request: safe, metadata: { card: safe } }))
    .catch((err) => {
      // A simultaneous duplicate submission won the race: report it as in progress, never charge twice.
      if (err instanceof AppError && err.code === "PAYMENT_STATE_CHANGED") throw conflict("This payment is already being processed. Please wait.", "PAYMENT_IN_PROGRESS");
      throw err;
    });

  const outcome = cardOutcome(card.cardNumber);
  if (outcome === "NETWORK_TIMEOUT") await gatewayDelay(4000);
  else await gatewayDelay(700 + randomInt(600));

  if (outcome === "PROCESSING_TIMEOUT") {
    // The issuer never answers. The payment stays PROCESSING and reconciliation resolves it later.
    const resolveAt = new Date(Date.now() + 15_000).toISOString();
    await prisma.payment.update({ where: { id: processing.id }, data: { metadata: { ...(processing.metadata as object), resolveAt, resolution: "FAILED" } } });
    log({ level: "WARN", source: "payments", message: `Processing timeout for ${reference}; awaiting reconciliation`, userId });
    return { payment: await prisma.payment.findUniqueOrThrow({ where: { id: processing.id } }), duplicate: false };
  }
  const result = await prisma.$transaction(async (tx) => {
    const fresh = await tx.payment.findUniqueOrThrow({ where: { id: processing.id } });
    if (outcome === "SUCCESS") return completeSuccess(tx, fresh, { action: "card_authorise", message: "Approved", durationMs: Date.now() - started });
    const f = CARD_FAILURES[outcome];
    return completeFailure(tx, fresh, { action: "card_authorise", failureCode: outcome, failureReason: f.reason, durationMs: Date.now() - started });
  });
  if (result.status === "FAILED") log({ level: "WARN", source: "payments", message: `Card payment ${reference} failed: ${result.failureCode}`, userId });
  return { payment: result, duplicate: false };
}

// ───────────── Bank transfer ─────────────

/**
 * Simulates the bank's transfer notifications (normally a webhook from the provider). The outcome is
 * decided and persisted here on the server; the browser only asks for a scenario.
 */
export async function simulateTransfer(userId: string | null, reference: string, outcome: TransferOutcome, actor?: Actor) {
  const payment = await prisma.payment.findFirst({ where: { reference, ...(userId ? { userId } : {}) } });
  if (!payment) throw notFound("Payment");
  if (payment.method !== "BANK_TRANSFER") throw unprocessable("This payment isn't a bank transfer", "WRONG_METHOD");
  const by = { actor: actor ?? null };
  return prisma.$transaction(async (tx) => {
    const p = await tx.payment.findUniqueOrThrow({ where: { id: payment.id } });
    switch (outcome) {
      case "success":
        if (p.status === "SUCCESSFUL") return p;
        if (isTerminal(p.status)) throw unprocessable(`This transfer is already ${p.status.toLowerCase()}`, "PAYMENT_CLOSED");
        return completeSuccess(tx, p, { ...by, action: "transfer_notification", message: "Transfer received and confirmed" });
      case "pending": {
        if (p.status !== "PENDING") throw unprocessable("Only pending transfers can be marked as awaiting confirmation", "PAYMENT_CLOSED");
        const attempts = await tx.paymentAttempt.count({ where: { paymentId: p.id } });
        await tx.paymentAttempt.create({ data: { paymentId: p.id, attemptNumber: attempts + 1, action: "transfer_notification", fromStatus: "PENDING", toStatus: "PENDING", outcomeCode: "AWAITING_SETTLEMENT", message: "Transfer detected, awaiting bank settlement" } });
        await tx.payment.update({ where: { id: p.id }, data: { metadata: { ...(p.metadata as object), customerConfirmedAt: new Date().toISOString() } } });
        return tx.payment.findUniqueOrThrow({ where: { id: p.id } });
      }
      case "delayed": {
        if (p.status !== "PENDING") throw unprocessable("Only pending transfers can be delayed", "PAYMENT_CLOSED");
        const confirmAt = new Date(Date.now() + 20_000).toISOString();
        const attempts = await tx.paymentAttempt.count({ where: { paymentId: p.id } });
        await tx.paymentAttempt.create({ data: { paymentId: p.id, attemptNumber: attempts + 1, action: "transfer_notification", fromStatus: "PENDING", toStatus: "PENDING", outcomeCode: "DELAYED", message: `Bank confirmation delayed until ${confirmAt}` } });
        await tx.payment.update({ where: { id: p.id }, data: { metadata: { ...(p.metadata as object), confirmAt } } });
        return tx.payment.findUniqueOrThrow({ where: { id: p.id } });
      }
      case "failed":
        if (isTerminal(p.status) || p.status === "SUCCESSFUL") throw unprocessable(`This transfer is already ${p.status.toLowerCase()}`, "PAYMENT_CLOSED");
        return completeFailure(tx, p, { ...by, action: "transfer_notification", failureCode: "TRANSFER_FAILED", failureReason: "The transfer was reversed by the sending bank" });
      case "expired":
        if (isTerminal(p.status) || p.status === "SUCCESSFUL") throw unprocessable(`This transfer is already ${p.status.toLowerCase()}`, "PAYMENT_CLOSED");
        await tx.payment.update({ where: { id: p.id }, data: { expiresAt: new Date() } });
        return completeFailure(tx, p, { ...by, action: "expiry", failureCode: "EXPIRED", failureReason: "The virtual account expired before a transfer was received" });
      case "duplicate": {
        // The provider sends the same "transfer received" notification twice. The second must be a no-op.
        let p2 = p;
        if (!isTerminal(p.status) && p.status !== "SUCCESSFUL") p2 = await completeSuccess(tx, p, { ...by, action: "transfer_notification", message: "Transfer received and confirmed" });
        const attempts = await tx.paymentAttempt.count({ where: { paymentId: p.id } });
        await tx.paymentAttempt.create({ data: { paymentId: p.id, attemptNumber: attempts + 1, action: "transfer_notification", fromStatus: p2.status, toStatus: p2.status, outcomeCode: "DUPLICATE_NOTIFICATION_IGNORED", message: "Duplicate transfer notification received and ignored" } });
        await audit({ actor: by.actor ?? { id: p.userId, role: "CUSTOMER" }, action: "payment.duplicate_notification_ignored", entityType: "Payment", entityId: p.id, metadata: { reference: p.reference } }, tx);
        return p2;
      }
    }
  });
}

// ───────────── USSD ─────────────

export async function confirmUssd(userId: string, reference: string, input: unknown) {
  const { pin } = parse(z.object({ pin: z.string().regex(/^\d{4}$/, "Enter your 4-digit PIN") }), input);
  const payment = await prisma.payment.findFirst({ where: { reference, userId } });
  if (!payment) throw notFound("Payment");
  if (payment.method !== "USSD") throw unprocessable("This payment isn't a USSD payment", "WRONG_METHOD");
  if (payment.status === "PROCESSING") throw conflict("This payment is already being processed", "PAYMENT_IN_PROGRESS");
  const current = await reconcilePayment(payment);
  if (current.status !== "PENDING") return { payment: current, duplicate: true };
  const started = Date.now();
  const processing = await prisma.$transaction((tx) => transition(tx, current, "PROCESSING", { action: "ussd_confirm", message: "PIN submitted to bank", request: { bank: (current.metadata as { bankName?: string }).bankName } }));
  const outcome = USSD_PINS.find((p) => p.pin === pin)?.outcome ?? "FAILED";
  await gatewayDelay(outcome === "TIMEOUT" ? 3000 : 900);
  const result = await prisma.$transaction(async (tx) => {
    const fresh = await tx.payment.findUniqueOrThrow({ where: { id: processing.id } });
    const durationMs = Date.now() - started;
    if (outcome === "SUCCESS") return completeSuccess(tx, fresh, { action: "ussd_confirm", message: "Approved by bank", durationMs });
    if (outcome === "TIMEOUT") return completeFailure(tx, fresh, { action: "ussd_confirm", failureCode: "USSD_TIMEOUT", failureReason: "The USSD session timed out before the bank confirmed", durationMs });
    if (outcome === "INSUFFICIENT_FUNDS") return completeFailure(tx, fresh, { action: "ussd_confirm", failureCode: "INSUFFICIENT_FUNDS", failureReason: "Insufficient funds in your bank account", durationMs });
    return completeFailure(tx, fresh, { action: "ussd_confirm", failureCode: "DECLINED", failureReason: "Transaction declined by your bank (incorrect PIN or limit reached)", durationMs });
  });
  return { payment: result, duplicate: false };
}

export async function cancelPayment(userId: string, reference: string) {
  const payment = await prisma.payment.findFirst({ where: { reference, userId } });
  if (!payment) throw notFound("Payment");
  if (payment.status === "CANCELLED") return payment;
  if (!["INITIATED", "PENDING"].includes(payment.status)) throw unprocessable(`A ${payment.status.toLowerCase()} payment can't be cancelled`, "PAYMENT_NOT_CANCELLABLE");
  return prisma.$transaction((tx) => cancelPaymentTx(tx, payment, { action: "customer_cancel", failureCode: "CANCELLED_BY_CUSTOMER", failureReason: "Cancelled by customer" }));
}

// ───────────── Reconciliation ─────────────

/**
 * Brings a payment up to date with the (simulated) provider: delayed confirmations land, processing
 * timeouts resolve and expired transfers/USSD sessions fail. Safe to call repeatedly.
 */
export async function reconcilePayment(payment: Payment, actor?: Actor): Promise<Payment> {
  if (isTerminal(payment.status) || payment.status === "SUCCESSFUL") return payment;
  const m = payment.metadata as { confirmAt?: string; resolveAt?: string };
  const now = Date.now();
  try {
    if (payment.status === "PENDING" && m.confirmAt && Date.parse(m.confirmAt) <= now) {
      return await prisma.$transaction((tx) => completeSuccess(tx, payment, { action: "reconciliation", message: "Delayed bank confirmation received", actor }));
    }
    if (payment.status === "PROCESSING" && m.resolveAt && Date.parse(m.resolveAt) <= now) {
      return await prisma.$transaction((tx) => completeFailure(tx, payment, { action: "reconciliation", failureCode: "PROCESSING_TIMEOUT", failureReason: "The card issuer didn't confirm in time. No money was taken.", actor }));
    }
    if ((payment.status === "PENDING" || payment.status === "INITIATED") && payment.expiresAt && payment.expiresAt.getTime() <= now) {
      const code = payment.method === "USSD" ? "USSD_TIMEOUT" : "EXPIRED";
      const reason = payment.method === "USSD" ? "The USSD session expired before the payment was confirmed" : "The virtual account expired before a transfer was received";
      return await prisma.$transaction((tx) => completeFailure(tx, payment, { action: "reconciliation", failureCode: code, failureReason: reason, actor }));
    }
  } catch (err) {
    // Another request reconciled it first; return the latest state.
    if (!(err instanceof AppError && err.code === "PAYMENT_STATE_CHANGED")) throw err;
  }
  return prisma.payment.findUniqueOrThrow({ where: { id: payment.id } });
}

export async function reconcileAll(actor?: Actor) {
  const open = await prisma.payment.findMany({ where: { status: { in: ["INITIATED", "PENDING", "PROCESSING"] } }, take: 200 });
  const changed: { reference: string; from: PaymentStatus; to: PaymentStatus }[] = [];
  for (const p of open) {
    const after = await reconcilePayment(p, actor);
    if (after.status !== p.status) changed.push({ reference: p.reference, from: p.status, to: after.status });
  }
  const { expired } = await expireStaleOrders();
  return { checked: open.length, changed, ordersExpired: expired };
}

// ───────────── Queries ─────────────

export const paymentFilterSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["INITIATED", "PENDING", "PROCESSING", "SUCCESSFUL", "FAILED", "CANCELLED", "REVERSED", "REFUNDED"]).optional(),
  method: z.enum(["CARD", "BANK_TRANSFER", "USSD", "WALLET"]).optional(),
  purpose: z.enum(["ORDER", "WALLET_FUNDING"]).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function listPayments(filter: Record<string, unknown>, scope: { userId?: string }) {
  const f = parse(paymentFilterSchema, filter);
  const where: Prisma.PaymentWhereInput = {
    ...(scope.userId ? { userId: scope.userId } : {}),
    ...(f.status ? { status: f.status } : {}),
    ...(f.method ? { method: f.method as PaymentMethod } : {}),
    ...(f.purpose ? { purpose: f.purpose } : {}),
    ...(f.from || f.to ? { createdAt: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } } : {}),
    ...(f.q
      ? { OR: [{ reference: { contains: f.q, mode: "insensitive" } }, { order: { reference: { contains: f.q, mode: "insensitive" } } }, ...(scope.userId ? [] : [{ user: { email: { contains: f.q, mode: "insensitive" as const } } }])] }
      : {}),
  };
  const [items, total, sums] = await Promise.all([
    prisma.payment.findMany({
      where,
      include: { order: { select: { id: true, reference: true } }, user: { select: { id: true, firstName: true, lastName: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
    }),
    prisma.payment.count({ where }),
    prisma.payment.groupBy({ by: ["status"], where, _count: { _all: true }, _sum: { amount: true } }),
  ]);
  return {
    items: items.map(publicPayment),
    total,
    page: f.page,
    pageSize: f.pageSize,
    summary: sums.map((s) => ({ status: s.status, count: s._count._all, amount: s._sum.amount ?? 0 })),
  };
}

/** Strips internal simulation fields before a payment leaves the server. */
export function publicPayment<T extends Payment>(p: T) {
  const m = { ...(p.metadata as Record<string, unknown>) };
  delete m.resolution;
  return { ...p, metadata: m };
}

export async function getPayment(reference: string, scope: { userId?: string }) {
  const p = await prisma.payment.findFirst({ where: { reference, ...(scope.userId ? { userId: scope.userId } : {}) } });
  if (!p) throw notFound("Payment");
  await reconcilePayment(p);
  const full = await prisma.payment.findUniqueOrThrow({
    where: { id: p.id },
    include: {
      attempts: { orderBy: { createdAt: "asc" } },
      order: { select: { id: true, reference: true, status: true, paymentStatus: true, total: true, paymentExpiresAt: true } },
      refunds: { select: { id: true, reference: true, amount: true, status: true, createdAt: true } },
      retryOf: { select: { reference: true, status: true } },
      retries: { select: { reference: true, status: true, createdAt: true } },
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
      walletTransactions: true,
    },
  });
  return publicPayment(full);
}

export async function getWallet(userId: string, opts: { category?: string; page: number; pageSize: number }) {
  const wallet = await prisma.wallet.upsert({ where: { userId }, create: { userId }, update: {} });
  const where: Prisma.WalletTransactionWhereInput = {
    walletId: wallet.id,
    ...(opts.category ? { category: opts.category as Prisma.EnumWalletTxCategoryFilter["equals"] } : {}),
  };
  const [items, total, funded, spent] = await Promise.all([
    prisma.walletTransaction.findMany({ where, orderBy: { createdAt: "desc" }, skip: (opts.page - 1) * opts.pageSize, take: opts.pageSize, include: { payment: { select: { reference: true, orderId: true } } } }),
    prisma.walletTransaction.count({ where }),
    prisma.walletTransaction.aggregate({ where: { walletId: wallet.id, category: "FUNDING" }, _sum: { amount: true } }),
    prisma.walletTransaction.aggregate({ where: { walletId: wallet.id, category: "PAYMENT" }, _sum: { amount: true } }),
  ]);
  return { wallet, items, total, page: opts.page, pageSize: opts.pageSize, totals: { funded: funded._sum.amount ?? 0, spent: spent._sum.amount ?? 0 } };
}

/** The customer's most recent unfinished wallet top-up, if any (so the wallet page can resume it). */
export function findOpenWalletFunding(userId: string) {
  return prisma.payment.findFirst({ where: { userId, purpose: "WALLET_FUNDING", status: { in: ["PENDING", "PROCESSING"] } }, orderBy: { createdAt: "desc" } });
}

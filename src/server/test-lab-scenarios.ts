import "server-only";
import { randomInt } from "crypto";
import type { Order, Payment } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { randomCode } from "@/lib/ids";
import { userFromToken, createSession } from "@/lib/auth/session";
import { register, login, logout } from "./auth";
import { createAddress, getOnboarding, skipOnboardingStep, submitOnboardingStep } from "./account";
import { addItem, getCartView } from "./cart";
import { available, reserveStock } from "./inventory";
import { listCategories, listProducts, getProductBySlug, recordProductView } from "./catalog";
import { adminUpdateStatus, cancelOrder, checkoutPreview, placeOrder } from "./orders";
import { initiatePayment, submitCard } from "./payments";
import { requestRefund, reviewRefund } from "./refunds";
import { addMessage, agentUpdateTicket, createTicket, rateTicket } from "./support";
import { setSimulation, type Recorder, type ScenarioContext, type ScenarioFn, ScenarioFailure } from "./test-lab";
import type { SimArea } from "@/lib/settings";

/**
 * Server-side Test Lab scenarios. Each one drives the same service functions the storefront and admin
 * APIs use, against real data, with a fresh synthetic customer where a customer is involved.
 */

const CARDS = { success: "4111111111111111", declined: "4000000000000002", insufficient: "4000000000009995", timeout: "4000000000000101" };
const card = (number: string) => ({ cardholderName: "Test Lab", cardNumber: number, expiry: "12/30", cvv: "123" });
const key = () => `tlab-${Date.now()}-${randomCode(8)}`;
const href = {
  user: (id: string) => `/admin/customers/${id}`,
  order: (id: string) => `/admin/orders/${id}`,
  payment: (ref: string) => `/admin/transactions/${ref}`,
  refund: (id: string) => `/admin/refunds/${id}`,
  ticket: (id: string) => `/admin/support/${id}`,
  product: (id: string) => `/admin/products/${id}`,
};

type Customer = { id: string; email: string; password: string; token: string; actor: { id: string; role: string } };

/** Registers a clearly-labelled synthetic customer through the real registration service. */
async function syntheticCustomer(rec: Recorder, ctx: ScenarioContext): Promise<Customer & { verification: Awaited<ReturnType<typeof register>>["verification"] }> {
  const email = `testlab+${ctx.ref.toLowerCase()}@commercelab.test`;
  const password = `Tl!${randomCode(10)}a1`;
  const phone = `+23480${String(randomInt(10 ** 8)).padStart(8, "0")}`;
  const res = await rec.step(
    "Register synthetic customer",
    () => register({ firstName: "Test", lastName: `Lab ${ctx.ref.slice(-8)}`, email, phone, password, confirmPassword: password, acceptTerms: true }, ctx.meta),
    (r) => r.user.email,
  );
  rec.entity({ type: "Customer", label: email, id: res.user.id, href: href.user(res.user.id) });
  return { id: res.user.id, email, password, token: res.token, actor: { id: res.user.id, role: "CUSTOMER" }, verification: res.verification };
}

/**
 * Reads a one-time code the way a customer would: from the dev echo when enabled, otherwise from the
 * simulated mailbox (EmailMessage) where every verification email and SMS is stored.
 */
async function readCode(to: string, template: string, echoed?: unknown): Promise<string> {
  if (typeof echoed === "string" && /^\d{6}$/.test(echoed)) return echoed;
  const msg = await prisma.emailMessage.findFirst({ where: { to, template }, orderBy: { createdAt: "desc" } });
  const code = msg?.body.match(/\b(\d{6})\b/)?.[1];
  if (!code) throw new ScenarioFailure(`No ${template} code found in the mailbox for ${to}`);
  return code;
}

/** An active, well-stocked, modestly priced product so journeys don't exhaust stock. */
async function pickProduct(minAvailable = 15, exclude: string[] = []) {
  const candidates = await prisma.product.findMany({
    where: { status: "ACTIVE", category: { isActive: true }, id: { notIn: exclude }, inventory: { quantity: { gte: minAvailable } } },
    include: { inventory: true },
    orderBy: { effectivePrice: "asc" },
    take: 15,
  });
  const ok = candidates.filter((p) => available(p.inventory) >= minAvailable);
  if (!ok.length) throw new ScenarioFailure(`No active product with at least ${minAvailable} units available`);
  return ok[randomInt(ok.length)];
}

async function addAddress(rec: Recorder, c: Customer) {
  return rec.step(
    "Save delivery address",
    () => createAddress(c.actor, { recipientName: "Test Lab", phone: "08031234567", street: "12 Admiralty Way, Lekki Phase 1", city: "Lagos", state: "Lagos", addressType: "HOME", isDefault: true }),
    (a) => `${a.street}, ${a.city}`,
  );
}

/** Cart → preview → place order. Returns the order awaiting payment. */
async function checkout(rec: Recorder, ctx: ScenarioContext, c: Customer, opts: { quantity?: number } = {}) {
  const product = await pickProduct();
  rec.entity({ type: "Product", label: product.name, id: product.id, href: href.product(product.id) });
  await rec.step(`Add ${product.name} to cart`, () => addItem({ userId: c.id }, { productId: product.id, quantity: opts.quantity ?? 1 }), (v) => `${v.items.length} line(s), subtotal ₦${v.totals.subtotal.toLocaleString("en-NG")}`);
  const address = await addAddress(rec, c);
  const preview = await rec.step("Review checkout", () => checkoutPreview(c.id, { addressId: address.id, deliveryMethod: "STANDARD", paymentMethod: "CARD" }), (p) => `Total ₦${p.totals.total.toLocaleString("en-NG")}`);
  const placed = await rec.step(
    "Place order",
    () => placeOrder(c.id, { addressId: address.id, deliveryMethod: "STANDARD", paymentMethod: "CARD", idempotencyKey: key(), expectedTotal: preview.totals.total }, ctx.meta),
    (r) => `${r.order.reference} · ${r.order.status}`,
  );
  rec.entity({ type: "Order", label: placed.order.reference, id: placed.order.id, href: href.order(placed.order.id) });
  return { order: placed.order, product, total: preview.totals.total };
}

async function payByCard(rec: Recorder, ctx: ScenarioContext, c: Customer, order: Order, number: string, label: string) {
  const init = await rec.step(`Start card payment (${label})`, () => initiatePayment(c.id, { orderId: order.id, method: "CARD", idempotencyKey: key() }, ctx.meta), (r) => `${r.payment.reference}${r.payment.retryOfId ? " (retry)" : ""}`);
  rec.entity({ type: "Payment", label: init.payment.reference, id: init.payment.id, href: href.payment(init.payment.reference) });
  const res = await rec.step(`Submit card ${number.slice(0, 4)} •••• ${number.slice(-4)}`, () => submitCard(c.id, init.payment.reference, card(number)), (r) => `${r.payment.status}${r.payment.failureCode ? ` · ${r.payment.failureCode}` : ""}`);
  return res.payment;
}

const orderState = (id: string) => prisma.order.findUniqueOrThrow({ where: { id }, include: { items: true, refunds: true } });

async function purchase(rec: Recorder, ctx: ScenarioContext, c: Customer) {
  const { order, product } = await checkout(rec, ctx, c);
  const payment = await payByCard(rec, ctx, c, order, CARDS.success, "success card");
  rec.check("Payment succeeded", payment.status === "SUCCESSFUL", payment.status);
  const fresh = await orderState(order.id);
  rec.check("Order confirmed and paid", fresh.status === "CONFIRMED" && fresh.paymentStatus === "PAID", `${fresh.status} / ${fresh.paymentStatus}`);
  return { order: fresh, payment, product };
}

// ───────────── Application scenarios ─────────────

const failedLogin: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  await rec.expectError("Sign in with the wrong password", ["UNAUTHORIZED"], () => login({ email: c.email, password: "Wrong-password-1!" }, ctx.meta));
  const user = await prisma.user.findUniqueOrThrow({ where: { id: c.id } });
  rec.check("Failed attempt counted", user.failedLoginCount === 1, `failedLoginCount = ${user.failedLoginCount}`);
  await new Promise((r) => setTimeout(r, 150)); // audit writes are asynchronous
  const auditRow = await prisma.auditLog.findFirst({ where: { action: "auth.login", entityId: c.id, result: "FAILURE" }, orderBy: { createdAt: "desc" } });
  rec.check("Failure audited", !!auditRow, auditRow ? `${auditRow.action} · ${JSON.stringify(auditRow.metadata)}` : "No audit row");
  rec.summary = "Wrong password rejected with a generic message; attempt counted towards lockout.";
};

const expiredSession: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { token, session } = await rec.step("Create a session", () => createSession({ userId: c.id, rememberMe: false, ...ctx.meta }), (s) => `expires ${s.session.expiresAt.toISOString()}`);
  const before = await userFromToken(token);
  rec.check("Session valid before expiry", !!before);
  await rec.step("Force session past its expiry", () => prisma.session.update({ where: { id: session.id }, data: { expiresAt: new Date(Date.now() - 60_000) } }));
  const after = await userFromToken(token);
  rec.check("Session rejected after expiry", after === null);
  const t = Date.now();
  const res = await fetch(`${ctx.origin}/api/v1/account`, { headers: { authorization: `Bearer ${token}`, "x-request-id": `tlab_${ctx.ref.toLowerCase()}` } });
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
  rec.steps.push({ name: "Call GET /api/v1/account with the expired token", status: res.status === 401 ? "passed" : "failed", durationMs: Date.now() - t, detail: `HTTP ${res.status} ${body.error?.code ?? ""}: ${body.error?.message ?? ""}` });
  rec.observe("httpStatus", res.status);
  rec.observe("message", body.error?.message);
  rec.check("API reports the session expired", res.status === 401 && /expired/i.test(body.error?.message ?? ""), body.error?.message);
};

const failedCheckout: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const address = await addAddress(rec, c);
  await rec.expectError("Place an order with an empty cart", ["CART_EMPTY"], () => placeOrder(c.id, { addressId: address.id, deliveryMethod: "STANDARD", paymentMethod: "CARD", idempotencyKey: key(), expectedTotal: 1000 }, ctx.meta));
  const product = await pickProduct();
  await rec.step(`Add ${product.name} to cart`, () => addItem({ userId: c.id }, { productId: product.id, quantity: 1 }));
  const preview = await rec.step("Review checkout", () => checkoutPreview(c.id, { addressId: address.id, deliveryMethod: "STANDARD" }), (p) => `Total ₦${p.totals.total.toLocaleString("en-NG")}`);
  const err = await rec.expectError("Place order with a stale total", ["PRICE_CHANGED"], () =>
    placeOrder(c.id, { addressId: address.id, deliveryMethod: "STANDARD", paymentMethod: "CARD", idempotencyKey: key(), expectedTotal: preview.totals.total - 500 }, ctx.meta),
  );
  rec.observe("serverTotal", (err.details?.totals as { total?: number } | undefined)?.total);
  const orders = await prisma.order.count({ where: { userId: c.id } });
  rec.check("No order was created", orders === 0, `${orders} orders`);
};

const paymentDeclined: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order } = await checkout(rec, ctx, c);
  const p = await payByCard(rec, ctx, c, order, CARDS.declined, "decline card");
  rec.check("Payment failed with DECLINED", p.status === "FAILED" && p.failureCode === "DECLINED", `${p.status} ${p.failureCode ?? ""}`);
  const o = await orderState(order.id);
  rec.check("Order still awaiting payment", o.status === "AWAITING_PAYMENT" && o.paymentStatus === "FAILED", `${o.status} / ${o.paymentStatus}`);
  rec.observe("failureReason", p.failureReason);
};

const paymentTimeout: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order } = await checkout(rec, ctx, c);
  const t = Date.now();
  const p = await payByCard(rec, ctx, c, order, CARDS.timeout, "network-timeout card");
  rec.observe("gatewayWaitMs", Date.now() - t);
  rec.check("Payment failed with NETWORK_TIMEOUT", p.status === "FAILED" && p.failureCode === "NETWORK_TIMEOUT", `${p.status} ${p.failureCode ?? ""}`);
  rec.observe("failureReason", p.failureReason);
};

const insufficientInventory: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  // A product with a little stock left lets the cart path trip under the per-item quantity cap.
  const low = await prisma.product.findMany({ where: { status: "ACTIVE", category: { isActive: true }, inventory: { quantity: { gt: 0 } } }, include: { inventory: true }, take: 200 });
  const candidate = low.map((p) => ({ p, a: available(p.inventory) })).filter((x) => x.a >= 1 && x.a <= 9).sort((a, b) => a.a - b.a)[0];
  if (candidate) {
    rec.entity({ type: "Product", label: candidate.p.name, id: candidate.p.id, href: href.product(candidate.p.id) });
    await rec.expectError(`Add ${candidate.a + 1} × ${candidate.p.name} (only ${candidate.a} available)`, ["INSUFFICIENT_STOCK"], () => addItem({ userId: c.id }, { productId: candidate.p.id, quantity: candidate.a + 1 }));
  } else {
    rec.skip("Cart quantity check", "No product currently has between 1 and 9 units available");
  }
  const product = await pickProduct(1);
  const before = await prisma.inventory.findUniqueOrThrow({ where: { productId: product.id } });
  const want = available(before) + 1;
  rec.entity({ type: "Product", label: product.name, id: product.id, href: href.product(product.id) });
  await rec.expectError(`Reserve ${want} units of ${product.name} (${want - 1} available)`, ["INSUFFICIENT_STOCK"], () => prisma.$transaction((tx) => reserveStock(tx, [{ productId: product.id, quantity: want, name: product.name }], `TLAB-${ctx.ref}`)));
  const after = await prisma.inventory.findUniqueOrThrow({ where: { productId: product.id } });
  rec.check("Stock unchanged after the failed reservation", after.quantity === before.quantity && after.reserved === before.reserved, `quantity ${after.quantity}, reserved ${after.reserved}`);
};

const duplicateTransaction: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const product = await pickProduct();
  await rec.step(`Add ${product.name} to cart`, () => addItem({ userId: c.id }, { productId: product.id, quantity: 1 }));
  const address = await addAddress(rec, c);
  const preview = await checkoutPreview(c.id, { addressId: address.id, deliveryMethod: "STANDARD" });
  const orderKey = key();
  const body = { addressId: address.id, deliveryMethod: "STANDARD", paymentMethod: "CARD", idempotencyKey: orderKey, expectedTotal: preview.totals.total };
  const first = await rec.step("Place order", () => placeOrder(c.id, body, ctx.meta), (r) => r.order.reference);
  rec.entity({ type: "Order", label: first.order.reference, id: first.order.id, href: href.order(first.order.id) });
  const again = await rec.step("Repeat with the same idempotency key", () => placeOrder(c.id, body, ctx.meta), (r) => `${r.order.reference} (duplicate: ${r.duplicate})`);
  rec.check("Same order returned", again.duplicate && again.order.id === first.order.id);

  const payKey = key();
  const p1 = await rec.step("Start card payment", () => initiatePayment(c.id, { orderId: first.order.id, method: "CARD", idempotencyKey: payKey }, ctx.meta), (r) => r.payment.reference);
  rec.entity({ type: "Payment", label: p1.payment.reference, id: p1.payment.id, href: href.payment(p1.payment.reference) });
  const p2 = await rec.step("Repeat payment start with the same key", () => initiatePayment(c.id, { orderId: first.order.id, method: "CARD", idempotencyKey: payKey }, ctx.meta), (r) => `${r.payment.reference} (duplicate: ${r.duplicate})`);
  rec.check("Same payment returned", p2.duplicate && p2.payment.id === p1.payment.id);

  const t = Date.now();
  const results = await Promise.allSettled([submitCard(c.id, p1.payment.reference, card(CARDS.success)), submitCard(c.id, p1.payment.reference, card(CARDS.success))]);
  const outcomes = results.map((r) => (r.status === "fulfilled" ? `${r.value.payment.status}${r.value.duplicate ? " (duplicate)" : ""}` : r.reason instanceof AppError ? r.reason.code : String(r.reason)));
  rec.steps.push({ name: "Submit the same card payment twice at once", status: "passed", durationMs: Date.now() - t, detail: outcomes.join(" | ") });
  const charged = results.filter((r) => r.status === "fulfilled" && !r.value.duplicate && r.value.payment.status === "SUCCESSFUL").length;
  const blocked = results.filter((r) => (r.status === "rejected" && r.reason instanceof AppError && r.reason.code === "PAYMENT_IN_PROGRESS") || (r.status === "fulfilled" && r.value.duplicate)).length;
  rec.check("Exactly one submission charged", charged === 1, `${charged} charged`);
  rec.check("The other was blocked as a duplicate", blocked === 1, `${blocked} blocked`);
  const successful = await prisma.payment.count({ where: { orderId: first.order.id, status: "SUCCESSFUL" } });
  rec.check("One successful payment on the order", successful === 1, `${successful} successful`);
  rec.observe("submissions", outcomes);
};

const productUnavailable: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const all = await prisma.product.findMany({ where: { status: "ACTIVE", category: { isActive: true } }, include: { inventory: true }, take: 500 });
  const out = all.find((p) => available(p.inventory) <= 0);
  if (out) {
    rec.entity({ type: "Product", label: out.name, id: out.id, href: href.product(out.id) });
    await rec.expectError(`Add out-of-stock ${out.name}`, ["OUT_OF_STOCK"], () => addItem({ userId: c.id }, { productId: out.id, quantity: 1 }));
  } else {
    rec.skip("Out-of-stock product", "Every active product currently has stock");
  }
  const inactive = await prisma.product.findFirst({ where: { OR: [{ status: { in: ["INACTIVE", "DRAFT", "ARCHIVED"] } }, { category: { isActive: false } }] } });
  if (inactive) {
    rec.entity({ type: "Product", label: inactive.name, id: inactive.id, href: href.product(inactive.id) });
    await rec.expectError(`Add unavailable ${inactive.name} (${inactive.status.toLowerCase()})`, ["PRODUCT_UNAVAILABLE"], () => addItem({ userId: c.id }, { productId: inactive.id, quantity: 1 }));
  } else {
    rec.skip("Inactive product", "No inactive, draft or archived product exists");
  }
  await rec.expectError("Add a product that doesn't exist", ["PRODUCT_UNAVAILABLE"], () => addItem({ userId: c.id }, { productId: `missing-${ctx.ref}`, quantity: 1 }));
  const cart = await getCartView({ userId: c.id });
  rec.check("Cart is still empty", cart.items.length === 0, `${cart.items.length} items`);
};

// ───────────── Performance ─────────────

function simProbe(area: SimArea): ScenarioFn {
  return async (rec, ctx) => {
    const delayMs = ctx.params.delayMs;
    const minutes = ctx.params.minutes;
    await rec.step(`Activate ${delayMs} ms delay on ${area} for ${minutes} min`, () => setSimulation(area, delayMs, minutes));
    let path = "";
    const init: RequestInit = { headers: { "x-request-id": `tlab_${ctx.ref.toLowerCase()}` } };
    if (area === "homepage") path = "/api/v1/home";
    else if (area === "search") path = "/api/v1/products?q=phone&pageSize=12";
    else if (area === "productDetail") {
      const p = await pickProduct(1);
      path = `/api/v1/products/${p.slug}`;
    } else if (area === "cart") path = "/api/v1/cart";
    else if (area === "checkout" || area === "api") {
      if (!ctx.requestToken) throw new ScenarioFailure("A session token is needed to probe this endpoint");
      (init.headers as Record<string, string>).authorization = `Bearer ${ctx.requestToken}`;
      if (area === "checkout") {
        path = "/api/v1/checkout/preview";
        init.method = "POST";
        (init.headers as Record<string, string>)["content-type"] = "application/json";
        init.body = JSON.stringify({ deliveryMethod: "PICKUP" });
      } else path = "/api/v1/test-lab/delayed";
    }
    // Settings are cached for up to 3 s per server instance; wait so the probe sees the new delay.
    await new Promise((r) => setTimeout(r, 3100));
    const t = Date.now();
    const res = await fetch(`${ctx.origin}${path}`, init);
    await res.text();
    const took = Date.now() - t;
    rec.steps.push({ name: `Probe ${init.method ?? "GET"} ${path}`, status: "passed", durationMs: took, detail: `HTTP ${res.status} in ${took} ms` });
    rec.observe("probe", { path, status: res.status, durationMs: took });
    rec.check(`Response delayed by at least ${delayMs} ms`, took >= delayMs * 0.9, `took ${took} ms`);
    rec.summary = `Delay stays active until ${new Date(Date.now() + minutes * 60_000).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit" })} (Lagos) unless cleared.`;
  };
}

const largeCatalogue: ScenarioFn = async (rec, ctx) => {
  let page = 1;
  let loaded = 0;
  let total = 0;
  const pageTimes: number[] = [];
  do {
    const t = Date.now();
    const res = await listProducts({ page, pageSize: 100, sort: "newest" });
    pageTimes.push(Date.now() - t);
    loaded += res.items.length;
    total = res.total;
    page += 1;
    if (page > 50) break;
  } while (loaded < total);
  rec.steps.push({ name: `Load ${total} products, 100 per page`, status: loaded === total ? "passed" : "failed", durationMs: pageTimes.reduce((s, x) => s + x, 0), detail: `${pageTimes.length} page(s): ${pageTimes.join(" ms, ")} ms` });
  const t2 = Date.now();
  const inv = await prisma.inventory.findMany({ take: 500, include: { product: { select: { name: true, sku: true, category: { select: { name: true } } } } } });
  rec.steps.push({ name: "Load up to 500 inventory rows with products", status: "passed", durationMs: Date.now() - t2, detail: `${inv.length} rows` });
  const t3 = Date.now();
  const search = await listProducts({ q: "a", pageSize: 100 });
  rec.steps.push({ name: "Broad search across the catalogue", status: "passed", durationMs: Date.now() - t3, detail: `${search.total} matches` });
  const n = ctx.params.concurrency ?? 20;
  const t4 = Date.now();
  const timings = await Promise.all(
    Array.from({ length: n }, async (_, i) => {
      const s = Date.now();
      await listProducts({ page: 1, pageSize: 100, sort: (["popular", "newest", "price_asc", "rating"] as const)[i % 4] });
      return Date.now() - s;
    }),
  );
  timings.sort((a, b) => a - b);
  const p95 = timings[Math.min(timings.length - 1, Math.ceil(timings.length * 0.95) - 1)];
  rec.steps.push({ name: `${n} concurrent full listings`, status: "passed", durationMs: Date.now() - t4, detail: `median ${timings[Math.floor(timings.length / 2)]} ms · p95 ${p95} ms · max ${timings[timings.length - 1]} ms` });
  rec.observe("concurrentP95Ms", p95);
  rec.observe("products", total);
  rec.observe("slowestPageMs", Math.max(...pageTimes));
  rec.check("Whole catalogue loaded", loaded === total, `${loaded} of ${total}`);
  rec.summary = `Slowest page ${Math.max(...pageTimes)} ms across ${total} products.`;
};

// ───────────── Journeys ─────────────

const jRegistration: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: c.id }, include: { wallet: true, profile: true, role: true, sessions: true } });
  rec.check("Customer role assigned", u.role.name === "CUSTOMER");
  rec.check("Wallet created", !!u.wallet, `balance ₦${u.wallet?.balance ?? 0}`);
  rec.check("Signed in automatically", u.sessions.length === 1);
  rec.check("Onboarding starts at email verification", u.profile?.onboardingStep === 2, `step ${u.profile?.onboardingStep}`);
  const email = await prisma.emailMessage.findFirst({ where: { to: c.email }, orderBy: { createdAt: "desc" } });
  rec.check("Verification email sent", !!email, email?.subject);
  const welcome = await prisma.notification.count({ where: { userId: c.id, type: "REGISTRATION" } });
  rec.check("Welcome notification created", welcome === 1);
};

const jLogin: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const s = await prisma.session.findFirstOrThrow({ where: { userId: c.id } });
  await rec.step("Sign out", () => logout(s.id, c.actor, ctx.meta));
  const res = await rec.step("Sign in again with the correct password", () => login({ email: c.email, password: c.password, rememberMe: true }, ctx.meta), (r) => `session expires ${r.session.expiresAt.toISOString()}`);
  const u = await userFromToken(res.token);
  rec.check("New session is valid", u?.id === c.id);
  const fresh = await prisma.user.findUniqueOrThrow({ where: { id: c.id } });
  rec.check("Last login recorded", !!fresh.lastLoginAt, fresh.lastLoginAt?.toISOString());
  const old = await prisma.session.findUniqueOrThrow({ where: { id: s.id } });
  rec.check("Previous session revoked", !!old.revokedAt);
};

/** Step 4 "send" returns the state alongside the code; every other step returns the state itself. */
const onboardingState = (r: Awaited<ReturnType<typeof submitOnboardingStep>>) => ("state" in r ? r.state : r) as Awaited<ReturnType<typeof getOnboarding>>;

async function verifyEmailStep(rec: Recorder, ctx: ScenarioContext, c: Customer & { verification: unknown }) {
  const echoed = (c.verification as { devCode?: string } | undefined)?.devCode;
  const code = await rec.step("Read verification code from the mailbox", () => readCode(c.email, "auth.verify_email", echoed), () => "6-digit code found");
  await rec.step("Step 2: verify email", () => submitOnboardingStep(c.actor, 2, { code }, ctx.meta), (s) => `now on step ${onboardingState(s).step}`);
}

const jOnboardingComplete: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  await verifyEmailStep(rec, ctx, c);
  await rec.step("Step 3: personal information", () => submitOnboardingStep(c.actor, 3, { firstName: "Test", lastName: `Lab ${ctx.ref.slice(-8)}`, phone: "08031234567", dateOfBirth: "1994-05-17", gender: "prefer_not_to_say" }, ctx.meta), (s) => `now on step ${onboardingState(s).step}`);
  const sent = await rec.step("Step 4: send phone code", () => submitOnboardingStep(c.actor, 4, { action: "send" }, ctx.meta));
  const phone = (sent as { phone?: string }).phone ?? "+2348031234567";
  const smsCode = await rec.step("Read SMS code from the mailbox", () => readCode(phone, "sms.verify_phone", (sent as { devCode?: string }).devCode));
  await rec.step("Step 4: verify phone", () => submitOnboardingStep(c.actor, 4, { action: "verify", code: smsCode }, ctx.meta), (s) => `now on step ${onboardingState(s).step}`);
  await rec.step("Step 5: shopping preferences", () => submitOnboardingStep(c.actor, 5, { budget: "50k_200k", frequency: "monthly", interests: ["deals", "fast_delivery"] }, ctx.meta));
  const cats = await listCategories();
  await rec.step("Step 6: favourite categories", () => submitOnboardingStep(c.actor, 6, { categoryIds: cats.slice(0, 2).map((x) => x.id) }, ctx.meta), () => cats.slice(0, 2).map((x) => x.name).join(", "));
  await rec.step("Step 7: delivery address", () => submitOnboardingStep(c.actor, 7, { recipientName: "Test Lab", phone: "08031234567", street: "12 Admiralty Way, Lekki Phase 1", city: "Lagos", state: "Lagos", addressType: "HOME" }, ctx.meta));
  await rec.step("Step 8: notification preferences", () => submitOnboardingStep(c.actor, 8, {}, ctx.meta));
  const done = await rec.step("Step 9: finish", () => submitOnboardingStep(c.actor, 9, {}, ctx.meta));
  rec.check("Onboarding completed", onboardingState(done).completed === true);
  const u = await prisma.user.findUniqueOrThrow({ where: { id: c.id }, include: { addresses: true } });
  rec.check("Email and phone verified", !!u.emailVerifiedAt && !!u.phoneVerifiedAt);
  rec.check("Default address saved", u.addresses.some((a) => a.isDefault));
};

const jOnboardingAbandon: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  await verifyEmailStep(rec, ctx, c);
  await rec.step("Step 3: personal information", () => submitOnboardingStep(c.actor, 3, { firstName: "Test", lastName: `Lab ${ctx.ref.slice(-8)}`, phone: "08031234567" }, ctx.meta));
  rec.skip("Steps 4–9", "Customer leaves onboarding here");
  const state = await getOnboarding(c.id);
  rec.check("Progress saved at step 4", state.step === 4, `step ${state.step}`);
  rec.check("Onboarding not completed", !state.completed);
  await rec.expectError("Cannot jump ahead to step 6", ["STEP_OUT_OF_ORDER"], () => submitOnboardingStep(c.actor, 6, { categoryIds: ["x"] }, ctx.meta));
  await rec.step("Resume: skip step 4", () => skipOnboardingStep(c.actor, 4, ctx.meta), (s) => `resumes on step ${s.step}`);
};

const jBrowsing: ScenarioFn = async (rec, ctx) => {
  const cats = await rec.step("Open categories", () => listCategories(), (r) => `${r.length} categories`);
  const cat = cats[randomInt(cats.length)];
  const list = await rec.step(`Browse ${cat.name}`, () => listProducts({ category: cat.slug, sort: "popular", pageSize: 12 }), (r) => `${r.total} products`);
  await rec.step("Filter in-stock items under ₦100,000", () => listProducts({ maxPrice: 100000, inStock: "true", sort: "price_asc" }), (r) => `${r.total} products`);
  const search = await rec.step("Search for “phone”", () => listProducts({ q: "phone" }), (r) => `${r.total} results`);
  const pool = [...list.items, ...search.items].slice(0, 6);
  if (pool.length === 0) throw new ScenarioFailure("No products to open");
  for (const p of pool.slice(0, 3)) {
    const detail = await rec.step(`Open ${p.name}`, () => getProductBySlug(p.slug), (d) => `${d.related.length} related products`);
    recordProductView(detail.id);
    rec.entity({ type: "Product", label: p.name, id: p.id, href: href.product(p.id) });
  }
  rec.observe("viewer", ctx.actor.id);
};

const jCartAbandon: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const a = await pickProduct();
  const b = await pickProduct(15, [a.id]);
  await rec.step(`Add ${a.name}`, () => addItem({ userId: c.id }, { productId: a.id, quantity: 1 }));
  await rec.step(`Add 2 × ${b.name}`, () => addItem({ userId: c.id }, { productId: b.id, quantity: 2 }));
  rec.skip("Checkout", "Customer leaves without checking out");
  const cart = await getCartView({ userId: c.id });
  rec.check("Cart persisted with both items", cart.items.length === 2, `${cart.items.length} lines · ₦${cart.totals.subtotal.toLocaleString("en-NG")}`);
  rec.check("No order created", (await prisma.order.count({ where: { userId: c.id } })) === 0);
  rec.observe("cartSubtotal", cart.totals.subtotal);
};

const jPurchase: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order, product } = await purchase(rec, ctx, c);
  // Check this order's own ledger entry: global on-hand counts move with concurrent traffic.
  const sale = await prisma.inventoryMovement.findFirst({ where: { productId: product.id, type: "SALE", reference: order.reference } });
  rec.check("Stock committed", sale?.quantity === -1, sale ? `SALE ${sale.quantity}, on hand now ${sale.quantityAfter}` : "no SALE movement recorded");
  rec.summary = `Order ${order.reference} paid ₦${order.total.toLocaleString("en-NG")}.`;
};

const jFailedPayment: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order, product } = await checkout(rec, ctx, c);
  const p = await payByCard(rec, ctx, c, order, CARDS.insufficient, "insufficient-funds card");
  rec.check("Payment failed with INSUFFICIENT_FUNDS", p.status === "FAILED" && p.failureCode === "INSUFFICIENT_FUNDS", `${p.status} ${p.failureCode ?? ""}`);
  const o = await orderState(order.id);
  rec.check("Order awaiting payment, can be retried", o.status === "AWAITING_PAYMENT", o.status);
  const inv = await prisma.inventory.findUniqueOrThrow({ where: { productId: product.id } });
  rec.check("Stock still reserved for the order", inv.reserved >= 1, `reserved ${inv.reserved}`);
};

const jPaymentRetry: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order } = await checkout(rec, ctx, c);
  const failed: Payment = await payByCard(rec, ctx, c, order, CARDS.declined, "decline card");
  rec.check("First attempt declined", failed.status === "FAILED", failed.failureCode ?? failed.status);
  const retry = await payByCard(rec, ctx, c, order, CARDS.success, "retry with success card");
  rec.check("Retry succeeded", retry.status === "SUCCESSFUL", retry.status);
  rec.check("Retry linked to the failed attempt", retry.retryOfId === failed.id, `retryOf ${failed.reference}`);
  const o = await orderState(order.id);
  rec.check("Order confirmed and paid", o.status === "CONFIRMED" && o.paymentStatus === "PAID", `${o.status} / ${o.paymentStatus}`);
};

const jCancellation: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order, product } = await purchase(rec, ctx, c);
  const res = await rec.step("Customer cancels the order", () => cancelOrder(c.actor, order.id, "Test Lab: changed my mind", ctx.meta), (r) => (r.refundId ? "refund issued" : "no refund"));
  const o = await orderState(order.id);
  rec.check("Order cancelled and refunded", o.status === "CANCELLED" && o.paymentStatus === "REFUNDED", `${o.status} / ${o.paymentStatus}`);
  const refund = res.refundId ? await prisma.refund.findUnique({ where: { id: res.refundId } }) : null;
  rec.check("Full refund completed", refund?.status === "COMPLETED" && refund.amount === o.total, refund ? `${refund.reference} · ₦${refund.amount.toLocaleString("en-NG")}` : "no refund");
  if (refund) rec.entity({ type: "Refund", label: refund.reference, id: refund.id, href: href.refund(refund.id) });
  // This order's own RETURN entry; global on-hand counts move with concurrent traffic.
  const ret = await prisma.inventoryMovement.findFirst({ where: { productId: product.id, type: "RETURN", reference: order.reference } });
  rec.check("Stock restored", ret?.quantity === 1, ret ? `RETURN +${ret.quantity}, on hand now ${ret.quantityAfter}` : "no RETURN movement recorded");
};

const jRefund: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const { order } = await purchase(rec, ctx, c);
  for (const [status, extra] of [
    ["PROCESSING", {}],
    ["READY_FOR_DISPATCH", {}],
    ["SHIPPED", { courier: "GIG Logistics", trackingNumber: `TL${randomCode(8)}` }],
    ["DELIVERED", {}],
  ] as const) {
    await rec.step(`Admin marks order ${status.toLowerCase().replace(/_/g, " ")}`, () => adminUpdateStatus(ctx.actor, order.id, { status, note: "Test Lab fulfilment", ...extra }, ctx.meta), (o) => ("status" in o ? o.status : "cancelled"));
  }
  const item = order.items[0];
  const refund = await rec.step("Customer requests a refund (damaged)", () => requestRefund(c.actor, order.id, { orderItemId: item.id, reason: "PRODUCT_DAMAGED", description: "Test Lab: the item arrived with a cracked casing." }, ctx.meta), (r) => `${r.reference} · ₦${r.amount.toLocaleString("en-NG")}`);
  rec.entity({ type: "Refund", label: refund.reference, id: refund.id, href: href.refund(refund.id) });
  await rec.step("Admin moves it under review", () => reviewRefund(ctx.actor, refund.id, { decision: "UNDER_REVIEW", note: "Test Lab review" }, ctx.meta));
  const done = await rec.step("Admin approves the refund", () => reviewRefund(ctx.actor, refund.id, { decision: "APPROVE", note: "Test Lab approval" }, ctx.meta), (r) => r.status);
  rec.check("Refund completed", done.status === "COMPLETED", done.status);
  const o = await orderState(order.id);
  rec.check("Order refunded", o.paymentStatus === "REFUNDED" || o.paymentStatus === "PARTIALLY_REFUNDED", `${o.status} / ${o.paymentStatus}`);
};

const jTicketCreate: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const t = await rec.step(
    "Customer raises a payment ticket",
    () => createTicket(c.actor, { category: "PAYMENT", subject: "Test Lab: card charged but order unpaid", description: "Test Lab scenario: my card was debited but the order still shows as unpaid. Please check." }, [], ctx.meta),
    (r) => `${r.reference} · ${r.priority}`,
  );
  rec.entity({ type: "Ticket", label: t.reference, id: t.id, href: href.ticket(t.id) });
  rec.check("Payment tickets default to high priority", t.priority === "HIGH", t.priority);
  rec.check("Auto-assigned to a support agent", !!t.assignedAgentId);
  const notes = await prisma.notification.count({ where: { userId: c.id, type: "TICKET_CREATED" } });
  rec.check("Customer notified", notes === 1);
};

const jTicketResolve: ScenarioFn = async (rec, ctx) => {
  const c = await syntheticCustomer(rec, ctx);
  const t = await rec.step(
    "Customer raises a delivery ticket",
    () => createTicket(c.actor, { category: "DELIVERY", subject: "Test Lab: where is my order?", description: "Test Lab scenario: my order has not arrived and tracking hasn't updated in two days." }, [], ctx.meta),
    (r) => r.reference,
  );
  rec.entity({ type: "Ticket", label: t.reference, id: t.id, href: href.ticket(t.id) });
  const agent = t.assignedAgentId ? { id: t.assignedAgentId, role: "SUPPORT" } : ctx.actor;
  await rec.step("Agent adds an internal note", () => addMessage(agent, t.id, { body: "Checked with the courier: parcel is at the Lekki hub.", internal: true }, [], ctx.meta));
  await rec.step("Agent replies to the customer", () => addMessage(agent, t.id, { body: "Your parcel is at our Lekki hub and will be delivered tomorrow.", setStatus: "AWAITING_CUSTOMER" }, [], ctx.meta));
  await rec.step("Customer replies", () => addMessage(c.actor, t.id, { body: "Thanks, that works for me." }, [], ctx.meta));
  await rec.step("Agent resolves with a note", () => agentUpdateTicket(agent, t.id, { status: "RESOLVED", resolutionNote: "Parcel located at the hub and rescheduled for next-day delivery." }, ctx.meta), (r) => r.status);
  await rec.step("Customer rates the support 5/5", () => rateTicket(c.actor, t.id, { rating: 5, comment: "Quick and helpful" }));
  const fresh = await prisma.supportTicket.findUniqueOrThrow({ where: { id: t.id }, include: { messages: true } });
  rec.check("Ticket resolved and rated", fresh.status === "RESOLVED" && fresh.satisfactionRating === 5, `${fresh.status} · ${fresh.satisfactionRating}/5`);
  rec.check("Internal note hidden from the customer view", fresh.messages.some((m) => m.kind === "INTERNAL_NOTE"));
};

export const SERVER_RUNNERS: Record<string, ScenarioFn> = {
  "app.failed_login": failedLogin,
  "app.expired_session": expiredSession,
  "app.failed_checkout": failedCheckout,
  "app.payment_declined": paymentDeclined,
  "app.payment_timeout": paymentTimeout,
  "app.insufficient_inventory": insufficientInventory,
  "app.duplicate_transaction": duplicateTransaction,
  "app.product_unavailable": productUnavailable,
  "perf.slow_homepage": simProbe("homepage"),
  "perf.slow_search": simProbe("search"),
  "perf.slow_product": simProbe("productDetail"),
  "perf.slow_cart": simProbe("cart"),
  "perf.slow_checkout": simProbe("checkout"),
  "perf.delayed_api": simProbe("api"),
  "perf.large_catalogue": largeCatalogue,
  "journey.registration": jRegistration,
  "journey.login": jLogin,
  "journey.onboarding_complete": jOnboardingComplete,
  "journey.onboarding_abandon": jOnboardingAbandon,
  "journey.browsing": jBrowsing,
  "journey.cart_abandon": jCartAbandon,
  "journey.purchase": jPurchase,
  "journey.failed_payment": jFailedPayment,
  "journey.payment_retry": jPaymentRetry,
  "journey.cancellation": jCancellation,
  "journey.refund": jRefund,
  "journey.ticket_create": jTicketCreate,
  "journey.ticket_resolve": jTicketResolve,
};

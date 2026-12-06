import { describe, expect, it } from "vitest";
import { GOOD_CARD, card, key, newCustomer, pickProduct, placeOrder, sleep } from "./helpers";

const pay = (c: any, orderId: string, method: string, extra: Record<string, unknown> = {}) =>
  c.post("/api/v1/payments", { orderId, method, idempotencyKey: key(), ...extra });

async function stock(c: any, productId: string) {
  const list = await c.get(`/api/v1/products?pageSize=100&inStock=false`);
  const all = [...list.data.items];
  if (list.data.totalPages > 1) all.push(...(await c.get(`/api/v1/products?pageSize=100&page=2`)).data.items);
  return all.find((p: any) => p.id === productId)?.stock?.available as number;
}

describe("checkout", () => {
  it("rejects an empty cart and a stale total, and is idempotent", async () => {
    const cust = await newCustomer("checkout");
    const c = cust.client;
    const empty = await c.post("/api/v1/checkout", { addressId: cust.addressId, deliveryMethod: "STANDARD", paymentMethod: "CARD", idempotencyKey: key(), expectedTotal: 1 });
    expect(empty.status).toBe(422);

    const p = await pickProduct(c);
    await c.post("/api/v1/cart/items", { productId: p.id, quantity: 1 });
    const prev = await c.post("/api/v1/checkout/preview", { addressId: cust.addressId, deliveryMethod: "EXPRESS" });
    expect(prev.status).toBe(200);
    const t = prev.data.totals;
    expect(t.total).toBe(t.subtotal - t.discount + t.deliveryFee + t.tax);

    const stale = await c.post("/api/v1/checkout", { addressId: cust.addressId, deliveryMethod: "EXPRESS", paymentMethod: "CARD", idempotencyKey: key(), expectedTotal: t.total + 1 });
    expect(stale.status).toBe(409);
    expect(stale.error?.code).toBe("PRICE_CHANGED");

    const missing = await c.post("/api/v1/checkout", { deliveryMethod: "EXPRESS", paymentMethod: "CARD", idempotencyKey: key(), expectedTotal: t.total });
    expect(missing.status).toBeGreaterThanOrEqual(400);

    const before = await stock(c, p.id);
    const k = key();
    const body = { addressId: cust.addressId, deliveryMethod: "EXPRESS", paymentMethod: "CARD", idempotencyKey: k, expectedTotal: t.total };
    const [a, b] = await Promise.all([c.post("/api/v1/checkout", body), c.post("/api/v1/checkout", body)]);
    const ok = [a, b].filter((r) => r.status < 300);
    expect(ok.length).toBeGreaterThanOrEqual(1);
    const ids = new Set(ok.map((r) => r.data.order.id));
    expect(ids.size).toBe(1);
    const again = await c.post("/api/v1/checkout", body);
    expect(again.data.order.id).toBe([...ids][0]);
    expect(await stock(c, p.id)).toBe(before - 1);

    const orders = await c.get("/api/v1/orders");
    expect(orders.data.items.filter((o: any) => o.id === again.data.order.id).length).toBe(1);
  });

  it("supports pickup with no delivery fee", async () => {
    const cust = await newCustomer("pickup");
    const p = await pickProduct(cust.client);
    await cust.client.post("/api/v1/cart/items", { productId: p.id, quantity: 1 });
    const prev = await cust.client.post("/api/v1/checkout/preview", { deliveryMethod: "PICKUP" });
    expect(prev.status).toBe(200);
    expect(prev.data.totals.deliveryFee).toBe(0);
  });
});

describe("card payments", () => {
  it("declines, then a retry succeeds and confirms the order", async () => {
    const cust = await newCustomer("card");
    const c = cust.client;
    const { order } = await placeOrder(cust, "CARD");
    expect(order.status).toBe("AWAITING_PAYMENT");

    const p1 = await pay(c, order.id, "CARD");
    expect(p1.status).toBe(201);
    const declined = await c.post(`/api/v1/payments/${p1.data.payment.reference}/card`, card("4000000000000002"));
    expect(declined.data.payment.status).toBe("FAILED");
    expect(declined.data.payment.failureCode).toBe("DECLINED");

    // Re-submitting to a finished payment replays its result instead of charging again.
    const replay = await c.post(`/api/v1/payments/${p1.data.payment.reference}/card`, GOOD_CARD);
    expect(replay.data.payment.status).toBe("FAILED");

    const p2 = await pay(c, order.id, "CARD");
    expect(p2.data.payment.retryOfId).toBe(p1.data.payment.id);
    const invalid = await c.post(`/api/v1/payments/${p2.data.payment.reference}/card`, card("4111111111111112"));
    expect(invalid.status).toBe(400);
    expect(invalid.error?.details?.fields?.cardNumber).toBeTruthy();
    const ok = await c.post(`/api/v1/payments/${p2.data.payment.reference}/card`, GOOD_CARD);
    expect(ok.data.payment.status).toBe("SUCCESSFUL");

    const o = await c.get(`/api/v1/orders/${order.id}`);
    expect(o.data.status).toBe("CONFIRMED");
    expect(o.data.paymentStatus).toBe("PAID");
    // Card details are never stored or returned in full.
    expect(JSON.stringify(o.data)).not.toContain("4111111111111111");

    const receipt = await c.raw("GET", `/api/v1/orders/${order.id}/receipt`);
    expect(receipt.status).toBe(200);
    expect(receipt.headers.get("content-type")).toContain("application/pdf");
  });

  it("returns the same payment for a repeated idempotency key and blocks double submits", async () => {
    const cust = await newCustomer("dup");
    const c = cust.client;
    const { order } = await placeOrder(cust, "CARD");
    const k = key();
    const a = await c.post("/api/v1/payments", { orderId: order.id, method: "CARD", idempotencyKey: k });
    const b = await c.post("/api/v1/payments", { orderId: order.id, method: "CARD", idempotencyKey: k });
    expect(b.data.payment.reference).toBe(a.data.payment.reference);
    expect(b.data.duplicate).toBe(true);

    const ref = a.data.payment.reference;
    const [x, y] = await Promise.all([c.post(`/api/v1/payments/${ref}/card`, GOOD_CARD), c.post(`/api/v1/payments/${ref}/card`, GOOD_CARD)]);
    const statuses = [x, y].map((r) => r.data?.payment?.status ?? r.error?.code);
    expect(statuses).toContain("SUCCESSFUL");
    const payments = await c.get(`/api/v1/payments?orderId=${order.id}`);
    expect(payments.data.items.filter((p: any) => p.status === "SUCCESSFUL").length).toBe(1);
  });

  it("resolves a processing timeout through reconciliation", async () => {
    const cust = await newCustomer("proc");
    const c = cust.client;
    const { order } = await placeOrder(cust, "CARD");
    const p = await pay(c, order.id, "CARD");
    const r = await c.post(`/api/v1/payments/${p.data.payment.reference}/card`, card("4000000000000127"));
    expect(r.data.payment.status).toBe("PROCESSING");
    let status = "PROCESSING";
    for (let i = 0; i < 12 && status === "PROCESSING"; i++) {
      await sleep(2000);
      status = (await c.get(`/api/v1/payments/${p.data.payment.reference}`)).data.status;
    }
    expect(["SUCCESSFUL", "FAILED"]).toContain(status);
  }, 60_000);
});

describe("bank transfer, USSD and wallet", () => {
  it("confirms a simulated bank transfer and ignores a duplicate notification", async () => {
    const cust = await newCustomer("transfer");
    const c = cust.client;
    const { order } = await placeOrder(cust, "BANK_TRANSFER");
    const p = await pay(c, order.id, "BANK_TRANSFER");
    expect(p.data.payment.status).toBe("PENDING");
    expect(p.data.payment.metadata.accountNumber).toMatch(/^\d{10}$/);
    const ref = p.data.payment.reference;
    const ok = await c.post(`/api/v1/payments/${ref}/transfer-simulation`, { outcome: "success" });
    expect(ok.data.payment.status).toBe("SUCCESSFUL");
    const dup = await c.post(`/api/v1/payments/${ref}/transfer-simulation`, { outcome: "duplicate" });
    expect(dup.status).toBeLessThan(500);
    const o = await c.get(`/api/v1/orders/${order.id}`);
    expect(o.data.paymentStatus).toBe("PAID");
    const wallet = await c.get("/api/v1/wallet");
    expect(wallet.data.wallet.balance).toBe(0);
  });

  it("fails a transfer and lets the customer retry by USSD", async () => {
    const cust = await newCustomer("ussd");
    const c = cust.client;
    const { order } = await placeOrder(cust, "BANK_TRANSFER");
    const p = await pay(c, order.id, "BANK_TRANSFER");
    const failed = await c.post(`/api/v1/payments/${p.data.payment.reference}/transfer-simulation`, { outcome: "failed" });
    expect(failed.data.payment.status).toBe("FAILED");

    const u = await pay(c, order.id, "USSD", { bankCode: "GTB" });
    expect(u.data.payment.status).toBe("PENDING");
    const wrong = await c.post(`/api/v1/payments/${u.data.payment.reference}/ussd/confirm`, { pin: "12" });
    expect(wrong.status).toBe(400);
    const ok = await c.post(`/api/v1/payments/${u.data.payment.reference}/ussd/confirm`, { pin: "1234" });
    expect(ok.data.payment.status).toBe("SUCCESSFUL");
  });

  it("cancels a pending USSD payment", async () => {
    const cust = await newCustomer("ussdcancel");
    const { order } = await placeOrder(cust, "USSD");
    const u = await pay(cust.client, order.id, "USSD", { bankCode: "ZENITH" });
    const r = await cust.client.post(`/api/v1/payments/${u.data.payment.reference}/cancel`);
    expect(r.data.payment?.status ?? r.data.status).toBe("CANCELLED");
  });

  it("refuses wallet payment without funds, then pays after funding", async () => {
    const cust = await newCustomer("wallet");
    const c = cust.client;
    const { order, preview } = await placeOrder(cust, "CARD");
    const broke = await pay(c, order.id, "WALLET");
    // Recorded as a failed transaction so the customer can see why and retry.
    expect(broke.data.payment.status).toBe("FAILED");
    expect(broke.data.payment.failureCode).toBe("INSUFFICIENT_BALANCE");

    const fund = await c.post("/api/v1/wallet/fund", { amount: preview.totals.total + 1000, method: "CARD", idempotencyKey: key() });
    expect(fund.status).toBeLessThan(300);
    const ref = fund.data.payment.reference;
    const funded = await c.post(`/api/v1/payments/${ref}/card`, GOOD_CARD);
    expect(funded.data.payment.status).toBe("SUCCESSFUL");
    expect((await c.get("/api/v1/wallet")).data.wallet.balance).toBe(preview.totals.total + 1000);

    const w = await pay(c, order.id, "WALLET");
    expect(w.data.payment.status).toBe("SUCCESSFUL");
    expect((await c.get("/api/v1/wallet")).data.wallet.balance).toBe(1000);
  });
});

describe("orders, cancellations and refunds", () => {
  it("cancels an unpaid order and releases stock", async () => {
    const cust = await newCustomer("cancel");
    const c = cust.client;
    const { order, productId } = await placeOrder(cust, "CARD", 2);
    const before = await stock(c, productId);
    const r = await c.post(`/api/v1/orders/${order.id}/cancel`, { reason: "Changed my mind about this" });
    expect(r.status).toBe(200);
    expect(await stock(c, productId)).toBe(before + 2);
    const again = await c.post(`/api/v1/orders/${order.id}/cancel`, { reason: "Changed my mind about this" });
    expect(again.status).toBeGreaterThanOrEqual(400);
  });

  it("auto-refunds a cancelled paid order", async () => {
    const cust = await newCustomer("refund");
    const c = cust.client;
    const { order } = await placeOrder(cust, "CARD");
    const p = await pay(c, order.id, "CARD");
    await c.post(`/api/v1/payments/${p.data.payment.reference}/card`, GOOD_CARD);
    const r = await c.post(`/api/v1/orders/${order.id}/cancel`, { reason: "Ordered the wrong size" });
    expect(r.status).toBe(200);
    const o = await c.get(`/api/v1/orders/${order.id}`);
    expect(o.data.status).toMatch(/CANCELLED|REFUNDED/);
    expect(o.data.paymentStatus).toBe("REFUNDED");
    expect(o.data.refunds[0].status).toBe("COMPLETED");
    expect(o.data.refunds[0].amount).toBe(o.data.total);
  });

  it("only allows refund requests on eligible orders", async () => {
    const cust = await newCustomer("refreq");
    const { order } = await placeOrder(cust, "CARD");
    const r = await cust.client.post(`/api/v1/orders/${order.id}/refunds`, { reason: "PRODUCT_DAMAGED", description: "Arrived broken in the box" });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });
});

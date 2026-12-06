import { describe, expect, it } from "vitest";
import { Client, GOOD_CARD, key, newCustomer, placeOrder } from "./helpers";

async function staff(email: string) {
  const c = new Client();
  await c.login(email, undefined, { portal: "admin" });
  return c;
}

/** A customer with a paid, confirmed order. */
async function paidOrder(tag: string) {
  const cust = await newCustomer(tag);
  const { order } = await placeOrder(cust, "CARD");
  const p = await cust.client.post("/api/v1/payments", { orderId: order.id, method: "CARD", idempotencyKey: key() });
  const r = await cust.client.post(`/api/v1/payments/${p.data.payment.reference}/card`, GOOD_CARD);
  expect(r.data.payment.status).toBe("SUCCESSFUL");
  return { cust, order };
}

describe("admin RBAC", () => {
  it("lets admins in, limits support agents and blocks customers", async () => {
    const admin = await staff("admin@commercelab.demo");
    const agent = await staff("support@commercelab.demo");
    const customer = new Client();
    await customer.login("customer@commercelab.demo");

    for (const p of ["dashboard?range=30d", "products", "inventory", "discounts", "settings", "audit-logs", "reports/sales"]) {
      expect((await admin.get(`/api/v1/admin/${p}`)).status, `admin ${p}`).toBe(200);
      expect((await agent.get(`/api/v1/admin/${p}`)).status, `agent ${p}`).toBe(403);
      expect((await customer.get(`/api/v1/admin/${p}`)).status, `customer ${p}`).toBe(403);
    }
    for (const p of ["orders", "payments", "refunds", "customers"]) {
      expect((await agent.get(`/api/v1/admin/${p}`)).status, `agent ${p}`).toBe(200);
      expect((await customer.get(`/api/v1/admin/${p}`)).status, `customer ${p}`).toBe(403);
    }
    expect((await agent.get("/api/v1/test-lab")).status).toBe(403);
    expect((await new Client().get("/api/v1/admin/orders")).status).toBe(401);
  });
});

describe("admin dashboard and reports", () => {
  it("returns metrics for each date preset and exports CSV", async () => {
    const admin = await staff("admin@commercelab.demo");
    for (const range of ["today", "yesterday", "7d", "30d", "90d"]) {
      const r = await admin.get(`/api/v1/admin/dashboard?range=${range}`);
      expect(r.status, range).toBe(200);
    }
    const custom = await admin.get("/api/v1/admin/dashboard?range=custom&from=2026-10-01&to=2026-10-31");
    expect(custom.status).toBe(200);
    const csv = await admin.raw("GET", "/api/v1/admin/reports/orders?format=csv");
    expect(csv.status).toBe(200);
    expect(csv.headers.get("content-type")).toContain("text/csv");
    const pdf = await admin.raw("GET", "/api/v1/admin/reports/revenue?format=pdf");
    expect(pdf.headers.get("content-type")).toContain("application/pdf");
  });
});

describe("order fulfilment and refunds", () => {
  it("moves an order to delivered, then approves a customer refund", async () => {
    const admin = await staff("admin@commercelab.demo");
    const { cust, order } = await paidOrder("fulfil");

    const skip = await admin.post(`/api/v1/admin/orders/${order.id}/status`, { status: "DELIVERED" });
    expect(skip.status).toBe(422);
    expect(skip.error?.code).toBe("INVALID_ORDER_TRANSITION");

    for (const status of ["PROCESSING", "READY_FOR_DISPATCH"]) {
      expect((await admin.post(`/api/v1/admin/orders/${order.id}/status`, { status })).status, status).toBe(200);
    }
    const noTracking = await admin.post(`/api/v1/admin/orders/${order.id}/status`, { status: "SHIPPED" });
    expect(noTracking.status).toBeGreaterThanOrEqual(400);
    expect((await admin.post(`/api/v1/admin/orders/${order.id}/status`, { status: "SHIPPED", courier: "GIG Logistics", trackingNumber: "GIG123456" })).status).toBe(200);
    expect((await admin.post(`/api/v1/admin/orders/${order.id}/status`, { status: "DELIVERED" })).status).toBe(200);

    const tracked = await cust.client.get(`/api/v1/orders/${order.id}`);
    expect(tracked.data.status).toBe("DELIVERED");
    expect(JSON.stringify(tracked.data)).toContain("GIG123456");

    const req = await cust.client.post(`/api/v1/orders/${order.id}/refunds`, { reason: "PRODUCT_DAMAGED", description: "The screen arrived cracked in the box." });
    expect(req.status).toBeLessThan(300);
    const refundId = req.data.id ?? req.data.refund?.id;

    const agent = await staff("support@commercelab.demo");
    expect((await agent.post(`/api/v1/admin/refunds/${refundId}/review`, { decision: "APPROVE" })).status).toBe(403);

    const noNote = await admin.post(`/api/v1/admin/refunds/${refundId}/review`, { decision: "REJECT" });
    expect(noNote.status).toBeGreaterThanOrEqual(400);
    const ok = await admin.post(`/api/v1/admin/refunds/${refundId}/review`, { decision: "APPROVE" });
    expect(ok.status).toBe(200);
    const refund = await cust.client.get(`/api/v1/refunds/${refundId}`);
    expect(refund.data.status).toBe("COMPLETED");
  });

  it("approves a customer's cancellation request for a processing order", async () => {
    const admin = await staff("admin@commercelab.demo");
    const { cust, order } = await paidOrder("cancelreq");
    await admin.post(`/api/v1/admin/orders/${order.id}/status`, { status: "PROCESSING" });
    const direct = await cust.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: "Found it cheaper elsewhere" });
    expect(direct.error?.code).toBe("CANCELLATION_REQUIRES_APPROVAL");
    expect((await cust.client.post(`/api/v1/orders/${order.id}/cancellation-request`, { reason: "Found it cheaper elsewhere" })).status).toBe(200);
    const d = await admin.post(`/api/v1/admin/orders/${order.id}/cancellation-decision`, { approve: true, decision: "APPROVE", note: "Approved" });
    expect(d.status, JSON.stringify(d.error)).toBe(200);
    const o = await cust.client.get(`/api/v1/orders/${order.id}`);
    expect(o.data.status).toBe("CANCELLED");
    expect(o.data.paymentStatus).toBe("REFUNDED");
  });
});

describe("inventory and promotions", () => {
  it("adjusts stock with a ledger entry and refuses to go below reservations", async () => {
    const admin = await staff("admin@commercelab.demo");
    const inv = await admin.get("/api/v1/admin/inventory?pageSize=5");
    const item = inv.data.items[0];
    const pid = item.productId ?? item.product?.id ?? item.id;
    const r = await admin.post(`/api/v1/admin/inventory/${pid}/adjust`, { type: "STOCK_IN", quantity: 5, reason: "Supplier delivery" });
    expect(r.status).toBe(200);
    const back = await admin.post(`/api/v1/admin/inventory/${pid}/adjust`, { type: "STOCK_OUT", quantity: 5, reason: "Undo test delivery" });
    expect(back.data.quantity).toBe(r.data.quantity - 5);
    const below = await admin.post(`/api/v1/admin/inventory/${pid}/adjust`, { type: "ADJUSTMENT", quantity: 0, reason: "Count" });
    if (back.data.reserved > 0) expect(below.error?.code).toBe("BELOW_RESERVED");
    else await admin.post(`/api/v1/admin/inventory/${pid}/adjust`, { type: "ADJUSTMENT", quantity: back.data.quantity, reason: "Restore count" });
    const moves = await admin.get(`/api/v1/admin/inventory/movements?productId=${pid}`);
    expect(moves.data.items.length).toBeGreaterThanOrEqual(2);
  });

  it("searches discounts within a status filter", async () => {
    const admin = await staff("admin@commercelab.demo");
    const r = await admin.get("/api/v1/admin/discounts?status=active&q=PHONES");
    expect(r.status).toBe(200);
    expect(r.data.items.map((d: any) => d.code)).toEqual(["PHONES15"]);
  });
});

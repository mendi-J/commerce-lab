import { describe, expect, it } from "vitest";
import { BASE, Client, newCustomer, placeOrder } from "./helpers";

describe("security", () => {
  it("sends secure headers", async () => {
    const r = await fetch(`${BASE}/`);
    expect(r.headers.get("x-frame-options")).toBe("DENY");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
    expect(r.headers.get("x-powered-by")).toBeNull();
  });

  it("rejects cookie-authenticated mutations from another origin (CSRF)", async () => {
    const c = new Client();
    await c.login("customer@commercelab.demo");
    c.origin = "https://evil.example";
    const r = await c.post("/api/v1/cart/items", { productId: "x", quantity: 1 });
    expect(r.status).toBe(403);
    expect(r.error?.code).toBe("CSRF_REJECTED");
    c.origin = null;
    const noOrigin = await c.post("/api/v1/auth/logout");
    expect(noOrigin.status).toBe(403);
  });

  it("requires authentication for private resources", async () => {
    const c = new Client();
    for (const p of ["/api/v1/account", "/api/v1/orders", "/api/v1/payments", "/api/v1/wallet", "/api/v1/notifications", "/api/v1/support/tickets"]) {
      expect((await c.get(p)).status, p).toBe(401);
    }
  });

  it("enforces role-based access", async () => {
    const customer = new Client();
    await customer.login("customer@commercelab.demo");
    expect((await customer.get("/api/v1/support/agents")).status).toBe(403);
    const agent = new Client();
    await agent.login("support@commercelab.demo");
    expect((await agent.get("/api/v1/support/agents")).status).toBe(200);
    // Staff can't place customer-only actions such as opening tickets.
    expect((await agent.post("/api/v1/support/tickets", {})).status).toBe(403);
  });

  it("isolates one customer's data from another", async () => {
    const a = await newCustomer("isoa");
    const b = await newCustomer("isob");
    const { order } = await placeOrder(a, "BANK_TRANSFER");
    const pay = await a.client.post("/api/v1/payments", { orderId: order.id, method: "BANK_TRANSFER", idempotencyKey: crypto.randomUUID() });
    expect((await b.client.get(`/api/v1/orders/${order.id}`)).status).toBe(404);
    expect((await b.client.post(`/api/v1/orders/${order.id}/cancel`, { reason: "Not mine at all" })).status).toBe(404);
    expect((await b.client.get(`/api/v1/payments/${pay.data.payment.reference}`)).status).toBe(404);
    expect((await b.client.post(`/api/v1/payments/${pay.data.payment.reference}/transfer-simulation`, { outcome: "success" })).status).toBe(404);
    expect((await b.client.del(`/api/v1/account/addresses/${a.addressId}`)).status).toBe(404);
    expect((await b.client.get("/api/v1/orders")).data.items.length).toBe(0);
  });

  it("rate limits sensitive endpoints", async () => {
    const c = new Client();
    let last = 0;
    for (let i = 0; i < 7; i++) last = (await c.post("/api/v1/auth/forgot-password", { email: "nobody@example.ng" })).status;
    expect(last).toBe(429);
  });

  it("returns a consistent error envelope for unknown API routes and bad JSON", async () => {
    const c = new Client();
    const r = await c.raw("POST", "/api/v1/auth/login", { body: "{not json", headers: { "content-type": "application/json" } });
    expect(r.status).toBe(400);
    const j = await r.json();
    expect(j.error.code).toBeTruthy();
    expect(j.error.requestId).toMatch(/^req_/);
  });
});

describe("support tickets", () => {
  it("opens a ticket with an attachment, gets an agent reply, resolves, rates and reopens", async () => {
    const cust = await newCustomer("support");
    const { order } = await placeOrder(cust, "CARD");
    const c = cust.client;

    const tooShort = await c.post("/api/v1/support/tickets", { category: "ORDER", subject: "Hi", description: "short" });
    expect(tooShort.status).toBe(400);

    const form = new FormData();
    form.set("category", "ORDER");
    form.set("subject", "Where is my order?");
    form.set("description", "I placed this order and would like an update on delivery.");
    form.set("orderId", order.id);
    form.append("files", new Blob(["delivery note"], { type: "text/plain" }), "note.txt");
    const res = await c.raw("POST", "/api/v1/support/tickets", { body: form });
    const body = await res.json();
    expect(res.status, JSON.stringify(body.error)).toBe(201);
    const ticket = body.data;
    const id = ticket.id ?? ticket.ticket?.id;

    const bad = new FormData();
    bad.set("category", "GENERAL");
    bad.set("subject", "Bad attachment test");
    bad.set("description", "This upload should be refused because of its type.");
    bad.append("files", new Blob(["MZ"], { type: "application/x-msdownload" }), "virus.exe");
    expect((await c.raw("POST", "/api/v1/support/tickets", { body: bad })).status).toBe(400);

    const agent = new Client();
    await agent.login("support@commercelab.demo");
    const view = await agent.get(`/api/v1/support/tickets/${id}`);
    expect(view.status).toBe(200);
    expect(JSON.stringify(view.data)).toContain(order.reference);

    expect((await agent.post(`/api/v1/support/tickets/${id}/messages`, { body: "Internal: checking with courier", internal: true })).status).toBeLessThan(300);
    expect((await agent.post(`/api/v1/support/tickets/${id}/messages`, { body: "Your order ships tomorrow.", setStatus: "RESOLVED" })).status).toBeLessThan(300);

    const mine = await c.get(`/api/v1/support/tickets/${id}`);
    const text = JSON.stringify(mine.data);
    expect(text).toContain("Your order ships tomorrow.");
    expect(text).not.toContain("Internal: checking with courier");
    expect(mine.data.status ?? mine.data.ticket?.status).toBe("RESOLVED");

    expect((await c.post(`/api/v1/support/tickets/${id}/rating`, { rating: 5, comment: "Great help" })).status).toBe(200);
    expect((await c.post(`/api/v1/support/tickets/${id}/reopen`, { reason: "Still has not arrived" })).status).toBe(200);

    const other = await newCustomer("support2");
    expect((await other.client.get(`/api/v1/support/tickets/${id}`)).status).toBe(404);
  });
});

describe("support concurrency", () => {
  it("serialises a reply and a resolve racing on the same ticket", async () => {
    const cust = await newCustomer("race");
    const t = await cust.client.post("/api/v1/support/tickets", { category: "GENERAL", subject: "Race condition check", description: "Checking that concurrent agent actions stay consistent." });
    const id = t.data.id ?? t.data.ticket?.id;
    const agent = new Client();
    await agent.login("support@commercelab.demo", undefined, { portal: "admin" });
    await Promise.all([
      agent.post(`/api/v1/support/tickets/${id}/messages`, { body: "Working on it", setStatus: "AWAITING_CUSTOMER" }),
      agent.patch(`/api/v1/support/tickets/${id}`, { status: "RESOLVED", resolutionNote: "Answered" }),
    ]);
    const view = await agent.get(`/api/v1/support/tickets/${id}`);
    const ticket = view.data.ticket ?? view.data;
    const changes = (ticket.messages as any[]).filter((m) => m.kind === "SYSTEM" && /^Status changed to/.test(m.body));
    const last = changes[changes.length - 1].body.replace("Status changed to ", "");
    // Whatever order they ran in, the stored status must match the last recorded change.
    expect(ticket.status).toBe(last === "Resolved" ? "RESOLVED" : "AWAITING_CUSTOMER");
  });
});

describe("notifications", () => {
  it("records order events and marks them read", async () => {
    const cust = await newCustomer("notif");
    await placeOrder(cust, "CARD");
    const c = cust.client;
    const list = await c.get("/api/v1/notifications");
    expect(list.status).toBe(200);
    expect(list.data.items.length).toBeGreaterThan(0);
    expect((await c.post("/api/v1/notifications/read-all")).status).toBe(200);
    const after = await c.get("/api/v1/notifications?unread=true");
    expect(after.data.items.length).toBe(0);
  });
});

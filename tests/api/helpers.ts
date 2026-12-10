import { randomBytes, randomUUID } from "node:crypto";

/** API tests run against a live server (dev, docker or deployed). Override with TEST_BASE_URL. */
export const BASE = process.env.TEST_BASE_URL ?? "http://localhost:3300";
export const DEMO_PASSWORD = "Demo@12345";
export const PASSWORD = "Test@12345";

export type ApiResult<T = any> = { status: number; data: T; error?: { code: string; message: string; details?: { fields?: Record<string, string> }; requestId?: string }; headers: Headers };

let ipCounter = 0;

/** Minimal cookie-jar HTTP client. Each client gets its own synthetic client IP so IP rate limits don't collide. */
export class Client {
  cookies = new Map<string, string>();
  ip = `10.${Math.floor(Math.random() * 200)}.${Math.floor(Math.random() * 250)}.${++ipCounter % 250}`;
  origin: string | null = BASE;

  get cookieHeader() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async raw(method: string, path: string, init: { body?: BodyInit; headers?: Record<string, string> } = {}) {
    // Synthetic per-client IP so IP-based rate limits stay isolated between tests. The app trusts
    // cf-connecting-ip first (set by Cloudflare's edge in production, passed through by the local
    // Workers preview) and x-forwarded-for elsewhere, so both carry the same value.
    const headers: Record<string, string> = { "cf-connecting-ip": this.ip, "x-forwarded-for": this.ip, ...init.headers };
    if (this.origin) headers.origin = this.origin;
    if (this.cookies.size) headers.cookie = this.cookieHeader;
    const res = await fetch(BASE + path, { method, headers, body: init.body, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [kv, ...attrs] = c.split(";");
      const i = kv.indexOf("=");
      const k = kv.slice(0, i);
      const v = kv.slice(i + 1);
      if (!v || attrs.some((a) => /max-age=0/i.test(a.trim()))) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
    return res;
  }

  async call<T = any>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<ApiResult<T>> {
    const res = await this.raw(method, path, {
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
    });
    const text = await res.text();
    let j: any = {};
    try {
      j = text ? JSON.parse(text) : {};
    } catch {
      j = { raw: text };
    }
    return { status: res.status, data: j.data, error: j.error, headers: res.headers };
  }
  get = <T = any>(p: string) => this.call<T>("GET", p);
  post = <T = any>(p: string, b: unknown = {}) => this.call<T>("POST", p, b);
  patch = <T = any>(p: string, b: unknown = {}) => this.call<T>("PATCH", p, b);
  del = <T = any>(p: string) => this.call<T>("DELETE", p);

  async login(email: string, password = DEMO_PASSWORD, extra: Record<string, unknown> = {}) {
    const r = await this.post("/api/v1/auth/login", { email, password, ...extra });
    if (r.status !== 200) throw new Error(`login ${email} failed: ${r.status} ${JSON.stringify(r.error)}`);
    return r;
  }
}

export const uniqueEmail = (tag: string) => `apitest+${tag}-${Date.now()}-${randomBytes(3).toString("hex")}@example.ng`;
export const uniquePhone = () => `080${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;
export const key = () => randomUUID();

/** Registers a fresh customer, verifies their email and adds a default address. */
export async function newCustomer(tag: string) {
  const c = new Client();
  const email = uniqueEmail(tag);
  const reg = await c.post("/api/v1/auth/register", {
    firstName: "Test",
    lastName: "Customer",
    email,
    phone: uniquePhone(),
    password: PASSWORD,
    confirmPassword: PASSWORD,
    acceptTerms: true,
  });
  if (reg.status !== 201) throw new Error(`register failed: ${reg.status} ${JSON.stringify(reg.error)}`);
  const code = reg.data.verification?.devCode;
  if (code) await c.post("/api/v1/auth/verify-email", { code });
  const addr = await c.post("/api/v1/account/addresses", {
    recipientName: "Test Customer",
    phone: "08031234567",
    street: "14 Admiralty Way, Lekki Phase 1",
    city: "Lagos",
    state: "Lagos",
    isDefault: true,
  });
  if (addr.status !== 201 && addr.status !== 200) throw new Error(`address failed: ${addr.status} ${JSON.stringify(addr.error)}`);
  const id = addr.data.id ?? addr.data.address?.id;
  return { client: c, email, userId: reg.data.user.id as string, addressId: id as string };
}

/** Picks an in-stock product priced in a range, with enough units for the test. */
export async function pickProduct(c: Client, opts: { minStock?: number; minPrice?: number; maxPrice?: number } = {}) {
  const r = await c.get(`/api/v1/products?inStock=true&sort=price_asc&pageSize=40${opts.minPrice ? `&minPrice=${opts.minPrice}` : ""}${opts.maxPrice ? `&maxPrice=${opts.maxPrice}` : ""}`);
  const pool = r.data.items.filter((x: any) => (x.stock?.available ?? 0) >= (opts.minStock ?? 10));
  if (!pool.length) throw new Error("no suitable product");
  return pool[Math.floor(Math.random() * pool.length)];
}

/** Puts one product in the cart and places an order; returns the order. */
export async function placeOrder(cust: Awaited<ReturnType<typeof newCustomer>>, method: "CARD" | "BANK_TRANSFER" | "USSD" | "WALLET", quantity = 1, productId?: string) {
  const c = cust.client;
  await c.del("/api/v1/cart");
  const pid = productId ?? (await pickProduct(c, { maxPrice: 60_000 })).id;
  const add = await c.post("/api/v1/cart/items", { productId: pid, quantity });
  if (add.status >= 300) throw new Error(`add to cart failed: ${JSON.stringify(add.error)}`);
  const prev = await c.post("/api/v1/checkout/preview", { addressId: cust.addressId, deliveryMethod: "STANDARD", paymentMethod: method });
  if (prev.status !== 200) throw new Error(`preview failed: ${JSON.stringify(prev.error)}`);
  const r = await c.post("/api/v1/checkout", {
    addressId: cust.addressId,
    deliveryMethod: "STANDARD",
    paymentMethod: method,
    idempotencyKey: key(),
    expectedTotal: prev.data.totals.total,
  });
  if (r.status >= 300) throw new Error(`checkout failed: ${r.status} ${JSON.stringify(r.error)}`);
  return { order: r.data.order, preview: prev.data, productId: pid };
}

export const GOOD_CARD = { cardholderName: "Test Customer", cardNumber: "4111 1111 1111 1111", expiry: "12/30", cvv: "123" };
export const card = (n: string) => ({ ...GOOD_CARD, cardNumber: n });
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

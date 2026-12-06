import { describe, expect, it } from "vitest";
import { Client, newCustomer, pickProduct } from "./helpers";

describe("catalogue", () => {
  const c = new Client();

  it("lists categories and at least 40 products", async () => {
    const cats = await c.get("/api/v1/categories");
    expect(cats.status).toBe(200);
    const list = cats.data.items ?? cats.data;
    expect(list.length).toBeGreaterThanOrEqual(9);
    const p = await c.get("/api/v1/products?pageSize=1");
    expect(p.data.total).toBeGreaterThanOrEqual(40);
  });

  it("filters by category, price, brand and rating", async () => {
    const r = await c.get("/api/v1/products?category=mobile-phones&minPrice=100000&maxPrice=2000000&pageSize=50");
    expect(r.status).toBe(200);
    expect(r.data.items.length).toBeGreaterThan(0);
    for (const p of r.data.items) {
      expect(p.category.slug).toBe("mobile-phones");
      expect(p.effectivePrice).toBeGreaterThanOrEqual(100000);
      expect(p.effectivePrice).toBeLessThanOrEqual(2000000);
    }
    const brand = await c.get("/api/v1/products?brand=Apple&pageSize=50");
    expect(brand.data.items.length).toBeGreaterThan(0);
    expect(brand.data.items.every((p: any) => p.brand === "Apple")).toBe(true);
    const rated = await c.get("/api/v1/products?minRating=4&pageSize=50");
    expect(rated.data.items.length).toBeGreaterThan(0);
    expect(rated.data.items.every((p: any) => p.rating >= 4)).toBe(true);
  });

  it("sorts by price both ways", async () => {
    const asc = (await c.get("/api/v1/products?sort=price_asc&pageSize=30")).data.items.map((p: any) => p.effectivePrice);
    expect(asc).toEqual([...asc].sort((a, b) => a - b));
    const desc = (await c.get("/api/v1/products?sort=price_desc&pageSize=30")).data.items.map((p: any) => p.effectivePrice);
    expect(desc).toEqual([...desc].sort((a, b) => b - a));
  });

  it("searches by keyword", async () => {
    const r = await c.get("/api/v1/products?q=iphone");
    expect(r.data.items.length).toBeGreaterThan(0);
    expect(r.data.items[0].name.toLowerCase()).toContain("iphone");
    const none = await c.get("/api/v1/products?q=zzzznotathing");
    expect(none.data.items).toEqual([]);
  });

  it("returns product detail with related products and 404 for unknown", async () => {
    const list = await c.get("/api/v1/products?pageSize=1");
    const d = await c.get(`/api/v1/products/${list.data.items[0].slug}`);
    expect(d.status).toBe(200);
    expect(JSON.stringify(d.data)).toContain("related");
    expect((await c.get("/api/v1/products/does-not-exist-xyz")).status).toBe(404);
  });

  it("rejects bad query parameters", async () => {
    expect((await c.get("/api/v1/products?sort=bogus")).status).toBe(400);
    expect((await c.get("/api/v1/products?pageSize=1000")).status).toBe(400);
  });
});

describe("cart", () => {
  it("keeps a guest cart and merges it on sign-in", async () => {
    const guest = new Client();
    const p = await pickProduct(guest);
    const add = await guest.post("/api/v1/cart/items", { productId: p.id, quantity: 2 });
    expect(add.status).toBeLessThan(300);
    expect(guest.cookies.has("cl_cart")).toBe(true);

    const cust = await newCustomer("merge");
    // Reuse the guest's cart cookie on the customer's next sign-in.
    cust.client.cookies.set("cl_cart", guest.cookies.get("cl_cart")!);
    await cust.client.post("/api/v1/auth/logout");
    cust.client.cookies.set("cl_cart", guest.cookies.get("cl_cart")!);
    await cust.client.login(cust.email, "Test@12345");
    const cart = await cust.client.get("/api/v1/cart");
    const item = cart.data.items.find((i: any) => (i.productId ?? i.product?.id) === p.id);
    expect(item?.quantity).toBe(2);
  });

  it("updates, saves for later, rejects over-stock and applies discount codes", async () => {
    const { client } = await newCustomer("cart");
    // 3 units must reach WELCOME10's ₦20,000 minimum purchase, or the code is (correctly) refused.
    const p = await pickProduct(client, { minPrice: 7_000, maxPrice: 60_000 });
    const add = await client.post("/api/v1/cart/items", { productId: p.id, quantity: 1 });
    expect(add.status).toBeLessThan(300);
    let cart = await client.get("/api/v1/cart");
    const item = cart.data.items[0];

    expect((await client.patch(`/api/v1/cart/items/${item.id}`, { quantity: 3 })).status).toBe(200);
    cart = await client.get("/api/v1/cart");
    expect(cart.data.items[0].quantity).toBe(3);

    const tooMany = await client.patch(`/api/v1/cart/items/${item.id}`, { quantity: 100000 });
    expect(tooMany.status).toBeGreaterThanOrEqual(400);

    expect((await client.patch(`/api/v1/cart/items/${item.id}`, { savedForLater: true })).status).toBe(200);
    cart = await client.get("/api/v1/cart");
    expect(cart.data.items.length).toBe(0);
    expect(cart.data.savedItems.length).toBe(1);
    await client.patch(`/api/v1/cart/items/${item.id}`, { savedForLater: false });

    const bad = await client.post("/api/v1/cart/discount", { code: "NOTACODE" });
    expect(bad.status).toBe(422);
    const expired = await client.post("/api/v1/cart/discount", { code: "BLACKFRIDAY" });
    expect(expired.status).toBe(422);
    const ok = await client.post("/api/v1/cart/discount", { code: "WELCOME10" });
    expect(ok.status).toBe(200);
    cart = await client.get("/api/v1/cart");
    expect(cart.data.totals.discount).toBeGreaterThan(0);

    expect((await client.del(`/api/v1/cart/items/${item.id}`)).status).toBe(200);
  });

  it("refuses unknown products", async () => {
    const r = await new Client().post("/api/v1/cart/items", { productId: "nope", quantity: 1 });
    expect(r.status).toBeGreaterThanOrEqual(400);
  });
});

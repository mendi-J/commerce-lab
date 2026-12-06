/**
 * CommerceLab seed. Creates roles, settings, catalogue, demo accounts and ~90 days of consistent
 * history (orders, payments + attempts, inventory movements, refunds, reviews, tickets, notifications).
 *
 *   npm run db:seed            # seeds only if the database has no users
 *   npm run db:seed -- --force # wipes application data and reseeds
 *
 * Demo accounts are created only when ENABLE_DEMO_ACCOUNTS=true (default outside production).
 * Otherwise set ADMIN_EMAIL and ADMIN_PASSWORD to create the first administrator.
 */
import { PrismaClient, type DeliveryMethod, type OrderStatus, type PaymentMethod, type Prisma, type RoleName } from "@prisma/client";
import bcrypt from "bcryptjs";
import products from "./seed-data/products.json";
import { ROLE_PERMISSIONS } from "../src/lib/auth/rbac";
import { DEFAULT_SETTINGS } from "../src/lib/settings";
import { computeTotals, discountAmount } from "../src/server/pricing";
import { DEFAULT_NOTIFICATION_PREFS } from "../src/server/notifications";

const prisma = new PrismaClient();
export const DEMO_PASSWORD = "Demo@12345";

// Deterministic RNG so every seed produces the same dataset.
let rngState = 20261206;
function rand() {
  rngState |= 0;
  rngState = (rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(rngState ^ (rngState >>> 15), 1 | rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
const int = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;
const chance = (p: number) => rand() < p;
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const code = (n: number) => Array.from({ length: n }, () => ALPHA[Math.floor(rand() * ALPHA.length)]).join("");
const ymd = (d: Date) => d.toISOString().slice(2, 10).replace(/-/g, "");
const addMin = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);
const addDays = (d: Date, days: number) => new Date(d.getTime() + days * 86400_000);
const NOW = new Date();

const CATEGORIES = [
  { slug: "electronics", name: "Electronics", description: "Smart speakers, headphones and wearables" },
  { slug: "mobile-phones", name: "Mobile Phones", description: "The latest smartphones from top brands" },
  { slug: "computers", name: "Computers", description: "Laptops and tablets for work and play" },
  { slug: "fashion", name: "Fashion", description: "Clothing and footwear for every occasion" },
  { slug: "home-and-living", name: "Home and Living", description: "Furniture, décor and kitchen essentials" },
  { slug: "groceries", name: "Groceries", description: "Pantry staples delivered to your door" },
  { slug: "beauty-and-personal-care", name: "Beauty and Personal Care", description: "Make-up, fragrance and skin care" },
  { slug: "sports-and-fitness", name: "Sports and Fitness", description: "Gear for training, games and recreation" },
  { slug: "accessories", name: "Accessories", description: "Chargers, cases, bags, watches and eyewear" },
];

const CUSTOMERS = [
  ["Amaka", "Nwosu", "customer@commercelab.demo"],
  ["Chinedu", "Okeke", "chinedu.okeke@example.ng"],
  ["Funmilayo", "Adeyemi", "funmi.adeyemi@example.ng"],
  ["Ibrahim", "Musa", "ibrahim.musa@example.ng"],
  ["Ngozi", "Eze", "ngozi.eze@example.ng"],
  ["Tolu", "Ogunleye", "tolu.ogunleye@example.ng"],
  ["Aisha", "Bello", "aisha.bello@example.ng"],
  ["Emeka", "Obi", "emeka.obi@example.ng"],
  ["Kemi", "Alabi", "kemi.alabi@example.ng"],
  ["Segun", "Afolabi", "segun.afolabi@example.ng"],
  ["Halima", "Yusuf", "halima.yusuf@example.ng"],
  ["Uche", "Nnamdi", "uche.nnamdi@example.ng"],
  ["Bisi", "Coker", "bisi.coker@example.ng"],
  ["Daniel", "Etim", "daniel.etim@example.ng"],
] as const;

const ADDRESSES = [
  { street: "14 Admiralty Way, Lekki Phase 1", city: "Lekki", state: "Lagos", postalCode: "105102" },
  { street: "27 Allen Avenue", city: "Ikeja", state: "Lagos", postalCode: "100271" },
  { street: "5 Aminu Kano Crescent, Wuse 2", city: "Abuja", state: "FCT", postalCode: "900288" },
  { street: "11 Trans-Amadi Road", city: "Port Harcourt", state: "Rivers", postalCode: "500272" },
  { street: "3 Ring Road", city: "Ibadan", state: "Oyo", postalCode: "200263" },
  { street: "22 Ogui Road", city: "Enugu", state: "Enugu", postalCode: "400102" },
  { street: "9 Ahmadu Bello Way", city: "Kaduna", state: "Kaduna", postalCode: "800283" },
  { street: "40 Sapele Road", city: "Benin City", state: "Edo", postalCode: "300251" },
];

const REVIEW_TEXT: Record<number, [string, string][]> = {
  5: [["Excellent purchase", "Exactly as described and delivery was quicker than expected. Very happy with it."], ["Love it", "Great quality for the price. I've already recommended it to friends."], ["Top notch", "Works perfectly. Packaging was neat and the rider was polite."]],
  4: [["Very good", "Good product overall. Took an extra day to arrive but quality is solid."], ["Worth it", "Does the job well. Would have liked more colour options."]],
  3: [["It's okay", "Average quality. It works, but I expected a bit more for the price."], ["Decent", "Not bad, not great. Delivery was fine."]],
  2: [["Disappointed", "The finish isn't great and it feels cheaper than the photos suggest."]],
  1: [["Not as described", "Stopped working after a few days. Requesting a return."]],
};

async function wipe() {
  // Order matters for foreign keys.
  const tables = [
    "SupportAttachment", "SupportMessage", "SupportTicket", "RefundEvent", "Refund", "WalletTransaction", "PaymentAttempt",
    "Payment", "DiscountUsage", "OrderStatusHistory", "OrderItem", "Order", "CartItem", "Cart", "ReviewReport", "Review",
    "InventoryMovement", "Inventory", "ProductImage", "Discount", "Product", "Category", "Notification", "AuditLog", "AppLog",
    "TestScenarioRun", "EmailMessage", "AuthToken", "Session", "Address", "Wallet", "UserProfile", "User", "Role", "Setting", "RateLimitBucket",
  ];
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t}"`).join(", ")} CASCADE`);
}

async function main() {
  const force = process.argv.includes("--force");
  const isProd = process.env.NODE_ENV === "production";
  const demo = process.env.ENABLE_DEMO_ACCOUNTS ? process.env.ENABLE_DEMO_ACCOUNTS === "true" : !isProd;

  const existingUsers = await prisma.user.count().catch(() => 0);
  if (existingUsers > 0 && !force) {
    console.log(`Database already has ${existingUsers} users — skipping seed (use --force to reseed).`);
    return;
  }
  if (force) {
    if (isProd && process.env.ALLOW_PRODUCTION_RESEED !== "true") throw new Error("Refusing to wipe a production database. Set ALLOW_PRODUCTION_RESEED=true to override.");
    await wipe();
  }

  console.log("Seeding roles and settings…");
  const roles = {} as Record<RoleName, string>;
  for (const name of ["CUSTOMER", "ADMIN", "SUPPORT"] as RoleName[]) {
    const r = await prisma.role.create({
      data: { name, description: { CUSTOMER: "Shopper", ADMIN: "Full administrative access", SUPPORT: "Customer support agent" }[name], permissions: [...ROLE_PERMISSIONS[name]] },
    });
    roles[name] = r.id;
  }
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.create({ data: { key, value: value as object } });
  }

  console.log("Seeding catalogue…");
  const catIds: Record<string, string> = {};
  for (const [i, c] of CATEGORIES.entries()) {
    const img = products.find((p) => p.category === c.slug)?.images[0];
    const cat = await prisma.category.create({ data: { ...c, imageUrl: img, sortOrder: i } });
    catIds[c.slug] = cat.id;
  }
  type SeedProduct = (typeof products)[number] & { id: string; effectivePrice: number; createdAt: Date; sold: number };
  const catalogue: SeedProduct[] = [];
  for (const [i, p] of products.entries()) {
    const createdAt = addDays(NOW, -int(95, 120) + Math.floor(i / 6)); // newest products added most recently
    const effectivePrice = p.discountPrice ?? p.price;
    const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const created = await prisma.product.create({
      data: {
        name: p.name, slug, sku: p.sku, description: p.description, brand: p.brand, categoryId: catIds[p.category],
        price: p.price, discountPrice: p.discountPrice, effectivePrice, specifications: p.specifications,
        isFeatured: p.featured || i % 9 === 0, createdAt, status: "ACTIVE",
        images: { create: p.images.map((url, idx) => ({ url, alt: `${p.name} image ${idx + 1}`, sortOrder: idx })) },
      },
    });
    catalogue.push({ ...p, id: created.id, effectivePrice, createdAt, sold: 0 });
  }
  // Add products in the last weeks so "recently added" is meaningful.
  for (const [n, p] of catalogue.slice(-8).entries()) {
    const createdAt = addDays(NOW, -(n * 2 + 1));
    p.createdAt = createdAt;
    await prisma.product.update({ where: { id: p.id }, data: { createdAt } });
  }

  console.log("Seeding staff and customers…");
  const hash = await bcrypt.hash(demo ? DEMO_PASSWORD : (process.env.ADMIN_PASSWORD ?? ""), 11);
  const staff: { id: string; role: RoleName; name: string }[] = [];
  if (demo) {
    for (const [first, last, email, role] of [
      ["Ada", "Okafor", "admin@commercelab.demo", "ADMIN"],
      ["Tunde", "Bakare", "support@commercelab.demo", "SUPPORT"],
      ["Chioma", "Eze", "support2@commercelab.demo", "SUPPORT"],
    ] as const) {
      const u = await prisma.user.create({
        data: { firstName: first, lastName: last, email, passwordHash: hash, phone: `+23480${int(10000000, 99999999)}`, roleId: roles[role], emailVerifiedAt: addDays(NOW, -120), termsAcceptedAt: addDays(NOW, -120), createdAt: addDays(NOW, -120), profile: { create: { onboardingStep: 9, onboardingCompletedAt: addDays(NOW, -120) } } },
      });
      staff.push({ id: u.id, role, name: `${first} ${last}` });
    }
  } else {
    if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
      throw new Error("Demo accounts are disabled: set ADMIN_EMAIL and ADMIN_PASSWORD (12+ chars) to create the first administrator.");
    }
    const u = await prisma.user.create({ data: { firstName: "Store", lastName: "Admin", email: process.env.ADMIN_EMAIL.toLowerCase(), passwordHash: hash, roleId: roles.ADMIN, emailVerifiedAt: NOW, termsAcceptedAt: NOW, profile: { create: { onboardingStep: 9, onboardingCompletedAt: NOW } } } });
    staff.push({ id: u.id, role: "ADMIN", name: "Store Admin" });
    console.log("Created administrator", process.env.ADMIN_EMAIL, "— demo customers and history skipped.");
    return;
  }
  const admin = staff[0];
  const agents = staff.filter((s) => s.role === "SUPPORT");

  type Cust = { id: string; first: string; last: string; email: string; phone: string; createdAt: Date; addresses: Prisma.JsonObject[]; wallet: number };
  const customers: Cust[] = [];
  for (const [i, [first, last, email]] of CUSTOMERS.entries()) {
    const createdAt = i === 0 ? addDays(NOW, -100) : addDays(NOW, -int(2, 98));
    const phone = `+2348${int(0, 1)}${int(10000000, 99999999)}`;
    const completed = i === 0 || i % 5 !== 3; // a few customers abandoned onboarding
    const step = completed ? 9 : pick([3, 4, 6, 7]);
    const prefCats = [pick(CATEGORIES).slug, pick(CATEGORIES).slug].map((s) => catIds[s]);
    const u = await prisma.user.create({
      data: {
        firstName: first, lastName: last, email, phone, passwordHash: hash, roleId: roles.CUSTOMER,
        emailVerifiedAt: addMin(createdAt, 3), phoneVerifiedAt: completed && i % 3 !== 1 ? addMin(createdAt, 6) : null,
        termsAcceptedAt: createdAt, createdAt, lastLoginAt: addDays(NOW, -int(0, 10)),
        profile: {
          create: {
            onboardingStep: step,
            onboardingCompletedAt: completed ? addMin(createdAt, 9) : null,
            onboardingSkipped: completed && i % 3 === 1 ? ["verify_phone"] : [],
            preferredCategoryIds: Array.from(new Set(prefCats)),
            shoppingPreferences: { budget: pick(["under_50k", "50k_200k", "200k_500k"]), frequency: pick(["weekly", "monthly", "occasionally"]), interests: ["deals", "new_arrivals"] },
            notificationPrefs: DEFAULT_NOTIFICATION_PREFS,
            gender: i % 2 ? "male" : "female",
          },
        },
      },
    });
    const addrCount = i === 0 ? 2 : completed ? 1 : 0;
    const addresses: Prisma.JsonObject[] = [];
    for (let a = 0; a < addrCount; a++) {
      const base = i === 0 ? ADDRESSES[a] : pick(ADDRESSES);
      const addr = await prisma.address.create({
        data: { userId: u.id, recipientName: `${first} ${last}`, phone, ...base, country: "Nigeria", addressType: a === 0 ? "HOME" : "WORK", isDefault: a === 0, createdAt },
      });
      addresses.push({ type: "DELIVERY", recipientName: addr.recipientName, phone, street: addr.street, city: addr.city, state: addr.state, country: "Nigeria", postalCode: addr.postalCode, addressType: addr.addressType });
    }
    await prisma.wallet.create({ data: { userId: u.id, createdAt } });
    customers.push({ id: u.id, first, last, email, phone, createdAt, addresses, wallet: 0 });
  }

  console.log("Seeding discounts…");
  const discounts = {
    WELCOME10: await prisma.discount.create({ data: { code: "WELCOME10", description: "10% off your order (max ₦15,000)", type: "PERCENTAGE", value: 10, minPurchase: 20000, maxDiscount: 15000, perCustomerLimit: 1, showAsBanner: true, bannerText: "New here? Take 10% off your first order with WELCOME10", startsAt: addDays(NOW, -110) } }),
    FLAT5000: await prisma.discount.create({ data: { code: "FLAT5000", description: "₦5,000 off orders above ₦50,000", type: "FIXED", value: 5000, minPurchase: 50000, usageLimit: 500, startsAt: addDays(NOW, -90), expiresAt: addDays(NOW, 60) } }),
    PHONES15: await prisma.discount.create({ data: { code: "PHONES15", description: "15% off mobile phones (max ₦100,000)", type: "PERCENTAGE", value: 15, scope: "CATEGORY", categoryId: catIds["mobile-phones"], maxDiscount: 100000, showAsBanner: true, bannerText: "Phone upgrade season: 15% off smartphones with PHONES15", startsAt: addDays(NOW, -30), expiresAt: addDays(NOW, 30) } }),
    GROCERY2K: await prisma.discount.create({ data: { code: "GROCERY2K", description: "₦2,000 off groceries over ₦10,000", type: "FIXED", value: 2000, scope: "CATEGORY", categoryId: catIds["groceries"], minPurchase: 10000, perCustomerLimit: 3, startsAt: addDays(NOW, -60) } }),
    AIRPODS20: await prisma.discount.create({ data: { code: "AIRPODS20", description: "20% off Apple AirPods", type: "PERCENTAGE", value: 20, scope: "PRODUCT", productId: catalogue.find((p) => p.name === "Apple Airpods")!.id, usageLimit: 50, startsAt: addDays(NOW, -20), expiresAt: addDays(NOW, 20) } }),
    BLACKFRIDAY: await prisma.discount.create({ data: { code: "BLACKFRIDAY", description: "Black Friday 25% off (ended)", type: "PERCENTAGE", value: 25, maxDiscount: 50000, startsAt: addDays(NOW, -40), expiresAt: addDays(NOW, -9) } }),
  };

  console.log("Seeding order history…");
  const delivery = DEFAULT_SETTINGS.delivery;
  const vatRate = DEFAULT_SETTINGS.commerce.vatRate;
  const sellable = catalogue.filter((p) => p.stock > 0);
  const orders: { id: string; reference: string; userId: string; status: OrderStatus; items: { id: string; productId: string; quantity: number; unitPrice: number }[]; deliveredAt: Date | null; paymentId: string | null; total: number; createdAt: Date; method: PaymentMethod }[] = [];

  const lifecycle = (ageDays: number): OrderStatus => {
    if (ageDays > 12) return pick(["DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED", "DELIVERED", "CANCELLED", "REFUNDED"] as OrderStatus[]);
    if (ageDays > 5) return pick(["DELIVERED", "DELIVERED", "SHIPPED", "OUT_FOR_DELIVERY", "CANCELLED"] as OrderStatus[]);
    if (ageDays > 1) return pick(["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "DELIVERED", "CANCELLED"] as OrderStatus[]);
    return pick(["CONFIRMED", "PROCESSING", "AWAITING_PAYMENT", "PAYMENT_PENDING", "CONFIRMED"] as OrderStatus[]);
  };
  const pathTo: Record<string, OrderStatus[]> = {
    CONFIRMED: ["CONFIRMED"],
    PROCESSING: ["CONFIRMED", "PROCESSING"],
    READY_FOR_DISPATCH: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH"],
    SHIPPED: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED"],
    OUT_FOR_DELIVERY: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY"],
    DELIVERED: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"],
    REFUNDED: ["CONFIRMED", "PROCESSING", "READY_FOR_DISPATCH", "SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED", "REFUND_REQUESTED", "REFUNDED"],
  };
  const FAILURES = [
    ["DECLINED", "Transaction declined by the card issuer (do not honour)"],
    ["INSUFFICIENT_FUNDS", "Insufficient funds on the card"],
    ["NETWORK_TIMEOUT", "The network timed out while contacting the card issuer. No money was taken."],
    ["GATEWAY_UNAVAILABLE", "The payment gateway is temporarily unavailable"],
  ] as const;
  const couriers = ["GIG Logistics", "DHL Nigeria", "Kwik Delivery", "Sendbox"];
  const walletTx: Prisma.WalletTransactionCreateManyInput[] = [];
  const auditRows: Prisma.AuditLogCreateManyInput[] = [];
  const notifRows: Prisma.NotificationCreateManyInput[] = [];

  async function addPayment(opts: { userId: string; orderId: string; amount: number; method: PaymentMethod; status: "SUCCESSFUL" | "FAILED" | "PENDING" | "CANCELLED"; createdAt: Date; failure?: readonly [string, string]; retryOfId?: string }) {
    const ref = `TXN-${ymd(opts.createdAt)}-${code(10)}`;
    const card = { brand: pick(["Visa", "Mastercard", "Verve"]), last4: pick(["1111", "4444", "0006", "0002", "9995"]), expiry: "09/28" };
    const metadata: Prisma.JsonObject =
      opts.method === "CARD" ? { card } : opts.method === "BANK_TRANSFER" ? { bankName: "Providus Bank (Simulated)", accountName: `CommerceLab Checkout ${ref.slice(-6)}`, accountNumber: `99${int(10000000, 99999999)}` } : opts.method === "USSD" ? { bankCode: "GTB", bankName: "GTBank", ussdCode: `*737*000*${opts.amount}*${ref.slice(-6)}#` } : {};
    const done = opts.status === "PENDING" ? null : addMin(opts.createdAt, opts.method === "BANK_TRANSFER" ? int(3, 25) : 1);
    const p = await prisma.payment.create({
      data: {
        reference: ref, userId: opts.userId, orderId: opts.orderId, method: opts.method, status: opts.status, amount: opts.amount,
        idempotencyKey: `seed-${ref}`, metadata, failureCode: opts.failure?.[0], failureReason: opts.failure?.[1], retryOfId: opts.retryOfId,
        createdAt: opts.createdAt, completedAt: done, expiresAt: opts.method === "BANK_TRANSFER" || opts.method === "USSD" ? addMin(opts.createdAt, 30) : null,
      },
    });
    const steps: [string, string, string, string?][] = [["initiate", "INITIATED", "INITIATED"]];
    if (opts.method === "BANK_TRANSFER" || opts.method === "USSD") steps.push(["issued", "INITIATED", "PENDING"]);
    if (opts.status !== "PENDING" && opts.status !== "CANCELLED") {
      const from = steps[steps.length - 1][2];
      if (opts.method !== "WALLET") steps.push(["authorise", from, "PROCESSING"]);
      steps.push(["result", opts.method === "WALLET" ? "INITIATED" : "PROCESSING", opts.status, opts.failure?.[0] ?? "APPROVED"]);
    }
    if (opts.status === "CANCELLED") steps.push(["customer_cancel", steps[steps.length - 1][2], "CANCELLED", "CANCELLED_BY_CUSTOMER"]);
    await prisma.paymentAttempt.createMany({
      data: steps.map(([action, from, to, outcome], n) => ({
        paymentId: p.id, attemptNumber: n + 1, action, fromStatus: from as never, toStatus: to as never, outcomeCode: outcome,
        message: to === "FAILED" ? opts.failure?.[1] : to === "SUCCESSFUL" ? "Approved" : undefined,
        durationMs: action === "authorise" || action === "result" ? int(400, 1800) : undefined,
        createdAt: addMin(opts.createdAt, n * (opts.method === "BANK_TRANSFER" ? 4 : 0.2)),
      })),
    });
    auditRows.push({ actorId: opts.userId, actorRole: "CUSTOMER", action: "payment.status_changed", entityType: "Payment", entityId: p.id, result: opts.status === "FAILED" ? "FAILURE" : "SUCCESS", metadata: { reference: ref, to: opts.status }, createdAt: done ?? opts.createdAt });
    return p;
  }

  const ORDER_COUNT = 150;
  for (let n = 0; n < ORDER_COUNT; n++) {
    // Demo customer gets a curated set below; spread the rest, weighting recent days more heavily.
    const cust = customers[1 + (n % (customers.length - 1))];
    if (cust.addresses.length === 0 && n % 4 !== 0) continue;
    const ageDays = Math.min(Math.floor(Math.pow(rand(), 1.4) * 90), Math.floor((NOW.getTime() - cust.createdAt.getTime()) / 86400_000));
    const createdAt = new Date(NOW.getTime() - ageDays * 86400_000 - int(0, 20) * 3600_000 - int(0, 59) * 60_000);
    await createOrder(cust, createdAt, lifecycle(ageDays));
  }

  // Curated history for the demo customer (customer@commercelab.demo).
  const demoCust = customers[0];
  await prisma.walletTransaction.deleteMany({ where: { wallet: { userId: demoCust.id } } });
  await createOrder(demoCust, addDays(NOW, -40), "DELIVERED", { productNames: ["Apple Airpods", "Apple iPhone Charger"], method: "CARD", review: true });
  await createOrder(demoCust, addDays(NOW, -25), "REFUNDED", { productNames: ["Table Lamp"], method: "WALLET" });
  await createOrder(demoCust, addDays(NOW, -6), "DELIVERED", { productNames: ["Puma Future Rider Trainers", "Premium Long Grain Rice (5kg)"], method: "BANK_TRANSFER", review: false });
  await createOrder(demoCust, addDays(NOW, -3), "SHIPPED", { productNames: ["Samsung Galaxy S10"], method: "CARD", withFailedFirst: true });
  await createOrder(demoCust, addDays(NOW, -1), "PROCESSING", { productNames: ["Ceramic Plant Pot", "Pure Natural Honey (500g)"], method: "USSD" });

  async function createOrder(
    cust: Cust,
    createdAt: Date,
    target: OrderStatus,
    opts: { productNames?: string[]; method?: PaymentMethod; review?: boolean; withFailedFirst?: boolean } = {},
  ) {
    const chosen = opts.productNames
      ? opts.productNames.map((nm) => catalogue.find((p) => p.name === nm)!)
      : Array.from(new Set(Array.from({ length: pick([1, 1, 1, 2, 2, 3]) }, () => pick(sellable))));
    const items = chosen.filter((p) => p.createdAt < createdAt || opts.productNames).map((p) => ({ product: p, quantity: p.effectivePrice > 300000 ? 1 : pick([1, 1, 2, 3]) }));
    if (items.length === 0) return;
    const deliveryMethod: DeliveryMethod = cust.addresses.length === 0 ? "PICKUP" : pick(["STANDARD", "STANDARD", "STANDARD", "EXPRESS", "PICKUP"]);
    const lines = items.map((i) => ({ productId: i.product.id, categoryId: catIds[i.product.category], unitPrice: i.product.effectivePrice, quantity: i.quantity }));
    let disc: { id: string; code: string; amount: number } | null = null;
    if (!opts.productNames && chance(0.18)) {
      const d = pick([discounts.FLAT5000, discounts.WELCOME10, discounts.PHONES15, discounts.GROCERY2K]);
      const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
      const { amount } = discountAmount(d, lines);
      if (amount > 0 && subtotal >= d.minPurchase && d.startsAt < createdAt && (!d.expiresAt || d.expiresAt > createdAt)) disc = { id: d.id, code: d.code, amount };
    }
    const totals = computeTotals({ lines, discount: disc?.amount ?? 0, deliveryMethod, delivery, vatRate });
    const method: PaymentMethod = opts.method ?? pick(["CARD", "CARD", "CARD", "CARD", "BANK_TRANSFER", "BANK_TRANSFER", "USSD", "WALLET"]);
    const reference = `CL-${ymd(createdAt)}-${code(6)}`;
    const address = deliveryMethod === "PICKUP" ? { type: "PICKUP", recipientName: `${cust.first} ${cust.last}`, phone: cust.phone, location: delivery.PICKUP.pickupLocation } : pick(cust.addresses);
    const unpaidExpired = target === "CANCELLED" && chance(0.6);
    const paid = !["AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(target) && !unpaidExpired;
    const path: OrderStatus[] = target === "CANCELLED" ? (unpaidExpired ? [] : ["CONFIRMED"]) : (pathTo[target] ?? []);
    const paidAt = addMin(createdAt, int(2, 25));
    const historyTimes = path.map((_, i) => (i === 0 ? paidAt : addDays(paidAt, i * (deliveryMethod === "EXPRESS" ? 0.35 : 0.8) + rand() * 0.3)));
    const deliveredIdx = path.indexOf("DELIVERED");
    const deliveredAt = deliveredIdx >= 0 ? historyTimes[deliveredIdx] : null;
    if (deliveredAt && deliveredAt > NOW) return;

    const order = await prisma.order.create({
      data: {
        reference, userId: cust.id, createdAt, updatedAt: historyTimes.at(-1) ?? createdAt,
        status: target, paymentStatus: target === "REFUNDED" ? "REFUNDED" : target === "CANCELLED" ? (unpaidExpired ? "UNPAID" : "REFUNDED") : paid ? "PAID" : target === "PAYMENT_PENDING" ? "PENDING" : "UNPAID",
        subtotal: totals.subtotal, discountAmount: totals.discount, deliveryFee: totals.deliveryFee, tax: totals.tax, total: totals.total,
        discountId: disc?.id, discountCode: disc?.code, deliveryMethod, shippingAddress: address,
        estimatedDelivery: addDays(createdAt, delivery[deliveryMethod].maxDays), deliveredAt,
        courier: path.includes("SHIPPED") ? pick(couriers) : null, trackingNumber: path.includes("SHIPPED") ? `TRK${int(10000000, 99999999)}` : null,
        paymentExpiresAt: addMin(createdAt, 30), paidAt: paid ? paidAt : null, inventoryReserved: !paid && !unpaidExpired,
        cancelledAt: target === "CANCELLED" ? (unpaidExpired ? addMin(createdAt, 31) : addDays(paidAt, 0.5)) : null,
        cancellationReason: target === "CANCELLED" ? (unpaidExpired ? "Payment window expired" : "Changed my mind") : null,
        items: { create: items.map((i) => ({ productId: i.product.id, productName: i.product.name, sku: i.product.sku, imageUrl: i.product.images[0], unitPrice: i.product.effectivePrice, quantity: i.quantity, lineTotal: i.product.effectivePrice * i.quantity, refundedQuantity: target === "REFUNDED" || (target === "CANCELLED" && !unpaidExpired) ? i.quantity : 0 })) },
      },
      include: { items: true },
    });
    if (disc) await prisma.discountUsage.create({ data: { discountId: disc.id, userId: cust.id, orderId: order.id, amount: disc.amount, createdAt } }).then(() => prisma.discount.update({ where: { id: disc!.id }, data: { usedCount: { increment: 1 } } }));

    const history: Prisma.OrderStatusHistoryCreateManyInput[] = [{ orderId: order.id, status: "AWAITING_PAYMENT", note: "Order placed", createdAt }];
    let successfulPaymentId: string | null = null;
    if (paid) {
      let retryOf: string | undefined;
      if (opts.withFailedFirst || (method === "CARD" && chance(0.15))) {
        const f = await addPayment({ userId: cust.id, orderId: order.id, amount: totals.total, method: "CARD", status: "FAILED", createdAt: addMin(createdAt, 1), failure: pick(FAILURES) });
        retryOf = f.id;
      }
      if (method === "WALLET") {
        // Fund the wallet first so the ledger balances.
        const top = Math.ceil((totals.total + 5000) / 10000) * 10000;
        const fund = await prisma.payment.create({ data: { reference: `TXN-${ymd(createdAt)}-${code(10)}`, userId: cust.id, purpose: "WALLET_FUNDING", method: "CARD", status: "SUCCESSFUL", amount: top, idempotencyKey: `seed-fund-${code(12)}`, metadata: { card: { brand: "Visa", last4: "1111", expiry: "09/28" } }, createdAt: addMin(createdAt, -10), completedAt: addMin(createdAt, -9) } });
        walletTx.push({ walletId: "", type: "CREDIT", category: "FUNDING", amount: top, balanceBefore: 0, balanceAfter: 0, reference: `WTX-${code(12)}`, paymentId: fund.id, description: "Wallet funding via card", createdAt: addMin(createdAt, -9), _userId: cust.id } as never);
      }
      const ok = await addPayment({ userId: cust.id, orderId: order.id, amount: totals.total, method, status: "SUCCESSFUL", createdAt: addMin(createdAt, 2), retryOfId: retryOf });
      successfulPaymentId = ok.id;
      if (method === "WALLET") walletTx.push({ walletId: "", type: "DEBIT", category: "PAYMENT", amount: totals.total, balanceBefore: 0, balanceAfter: 0, reference: `WTX-${code(12)}`, paymentId: ok.id, description: `Payment for order ${reference}`, createdAt: paidAt, _userId: cust.id } as never);
      path.forEach((s, i) => history.push({ orderId: order.id, status: s, note: i === 0 ? `Payment ${ok.reference} received` : s === "SHIPPED" ? "Handed to courier" : undefined, actorId: i === 0 || s === "REFUND_REQUESTED" ? null : admin.id, createdAt: historyTimes[i] }));
      for (const it of items) it.product.sold += it.quantity;
      notifRows.push({ userId: cust.id, type: "ORDER_CONFIRMED", title: `Order ${reference} confirmed`, body: "Your order is confirmed and will be prepared for delivery.", link: `/account/orders/${order.id}`, createdAt: paidAt, readAt: chance(0.7) ? addDays(paidAt, 0.2) : null });
      if (deliveredAt) notifRows.push({ userId: cust.id, type: "ORDER_DELIVERED", title: `Order ${reference} delivered`, body: "Enjoy your purchase! You can now leave a review.", link: `/account/orders/${order.id}`, createdAt: deliveredAt, readAt: chance(0.6) ? addDays(deliveredAt, 0.3) : null });

      if (target === "CANCELLED") {
        const cancelAt = addDays(paidAt, 0.5);
        history.push({ orderId: order.id, status: "CANCELLED", note: "Changed my mind", actorId: cust.id, createdAt: cancelAt });
        await prisma.payment.update({ where: { id: ok.id }, data: { status: "REFUNDED", refundedAmount: totals.total } });
        const r = await prisma.refund.create({ data: { reference: `RFD-${ymd(cancelAt)}-${code(6)}`, orderId: order.id, paymentId: ok.id, userId: cust.id, amount: totals.total, reason: "CUSTOMER_CANCELLATION", description: "Changed my mind", status: "COMPLETED", reviewedById: admin.id, reviewedAt: cancelAt, completedAt: cancelAt, adminNotes: "Automatic refund on cancellation", createdAt: cancelAt } });
        await prisma.refundEvent.createMany({ data: [{ refundId: r.id, status: "APPROVED", note: "Automatically approved", createdAt: cancelAt }, { refundId: r.id, status: "COMPLETED", createdAt: cancelAt }] });
        if (method === "WALLET") walletTx.push({ walletId: "", type: "CREDIT", category: "REFUND", amount: totals.total, balanceBefore: 0, balanceAfter: 0, reference: `WTX-${code(12)}`, paymentId: ok.id, description: `Refund ${r.reference}`, createdAt: cancelAt, _userId: cust.id } as never);
        for (const it of items) it.product.sold -= it.quantity;
      }
      if (target === "REFUNDED") {
        const reqAt = historyTimes[path.indexOf("REFUND_REQUESTED")];
        const doneAt = historyTimes[path.indexOf("REFUNDED")];
        await prisma.payment.update({ where: { id: ok.id }, data: { status: "REFUNDED", refundedAmount: totals.total } });
        const reason = pick(["PRODUCT_DAMAGED", "WRONG_PRODUCT", "QUALITY_ISSUE"] as const);
        const r = await prisma.refund.create({ data: { reference: `RFD-${ymd(reqAt)}-${code(6)}`, orderId: order.id, paymentId: ok.id, userId: cust.id, amount: totals.total, reason, description: reason === "PRODUCT_DAMAGED" ? "The item arrived with a cracked casing." : reason === "WRONG_PRODUCT" ? "I received a different colour from what I ordered." : "Quality is much lower than described.", status: "COMPLETED", reviewedById: admin.id, reviewedAt: addDays(reqAt, 0.5), completedAt: doneAt, adminNotes: "Verified with photos from customer.", createdAt: reqAt } });
        await prisma.refundEvent.createMany({ data: [{ refundId: r.id, status: "REQUESTED", actorId: cust.id, createdAt: reqAt }, { refundId: r.id, status: "UNDER_REVIEW", actorId: admin.id, createdAt: addDays(reqAt, 0.3) }, { refundId: r.id, status: "APPROVED", actorId: admin.id, createdAt: addDays(reqAt, 0.5) }, { refundId: r.id, status: "COMPLETED", actorId: admin.id, createdAt: doneAt }] });
        if (method === "WALLET") walletTx.push({ walletId: "", type: "CREDIT", category: "REFUND", amount: totals.total, balanceBefore: 0, balanceAfter: 0, reference: `WTX-${code(12)}`, paymentId: ok.id, description: `Refund ${r.reference}`, createdAt: doneAt, _userId: cust.id } as never);
        if (reason === "WRONG_PRODUCT") for (const it of items) it.product.sold -= it.quantity; // restocked
        notifRows.push({ userId: cust.id, type: "REFUND_COMPLETED", title: "Refund completed", body: `₦${totals.total.toLocaleString("en-NG")} for order ${reference} has been refunded.`, link: `/account/refunds/${r.id}`, createdAt: doneAt });
      }
    } else if (target === "PAYMENT_PENDING") {
      await addPayment({ userId: cust.id, orderId: order.id, amount: totals.total, method: "BANK_TRANSFER", status: "PENDING", createdAt: addMin(createdAt, 1) });
      history.push({ orderId: order.id, status: "PAYMENT_PENDING", note: "Awaiting bank transfer", createdAt: addMin(createdAt, 1) });
    } else if (unpaidExpired) {
      if (chance(0.6)) await addPayment({ userId: cust.id, orderId: order.id, amount: totals.total, method: "CARD", status: "FAILED", createdAt: addMin(createdAt, 2), failure: pick(FAILURES) });
      history.push({ orderId: order.id, status: "CANCELLED", note: "Payment window expired", createdAt: addMin(createdAt, 31) });
      notifRows.push({ userId: cust.id, type: "PAYMENT_FAILED", title: "Payment failed", body: "Your payment could not be completed.", link: `/account/orders/${order.id}`, createdAt: addMin(createdAt, 2) });
    } else if (target === "AWAITING_PAYMENT" && chance(0.5)) {
      await addPayment({ userId: cust.id, orderId: order.id, amount: totals.total, method: "CARD", status: "FAILED", createdAt: addMin(createdAt, 1), failure: pick(FAILURES) });
    }
    await prisma.orderStatusHistory.createMany({ data: history });
    auditRows.push({ actorId: cust.id, actorRole: "CUSTOMER", action: "order.created", entityType: "Order", entityId: order.id, metadata: { reference, total: totals.total }, createdAt });

    orders.push({ id: order.id, reference, userId: cust.id, status: target, items: order.items.map((i) => ({ id: i.id, productId: i.productId, quantity: i.quantity, unitPrice: i.unitPrice })), deliveredAt, paymentId: successfulPaymentId, total: totals.total, createdAt, method });

    // Reviews for a share of delivered orders.
    if (target === "DELIVERED" && deliveredAt && (opts.review ?? chance(0.55))) {
      for (const it of order.items) {
        const exists = await prisma.review.findUnique({ where: { productId_userId: { productId: it.productId, userId: cust.id } } });
        if (exists) continue;
        const rating = pick([5, 5, 5, 4, 4, 4, 3, 2, 5, 4, 1]);
        const [title, body] = pick(REVIEW_TEXT[rating]);
        await prisma.review.create({ data: { productId: it.productId, userId: cust.id, orderId: order.id, rating, title, body, isVerifiedPurchase: true, createdAt: addDays(deliveredAt, rand() * 3) } });
        if (opts.review) break; // leave the second demo item unreviewed so the review flow can be tried
      }
    }
  }

  console.log("Seeding inventory and wallet ledgers…");
  for (const p of catalogue) {
    // Opening stock = current stock + net units sold, so the movement ledger reconciles exactly.
    const reserved = await prisma.orderItem.aggregate({ where: { productId: p.id, order: { inventoryReserved: true } }, _sum: { quantity: true } });
    const res = reserved._sum.quantity ?? 0;
    const current = p.stock === 0 ? 0 : Math.max(p.stock, res);
    const opening = current + p.sold;
    await prisma.inventory.create({ data: { productId: p.id, quantity: current, reserved: Math.min(res, current), lowStockThreshold: p.effectivePrice > 500000 ? 3 : 5 } });
    await prisma.inventoryMovement.create({ data: { productId: p.id, type: "STOCK_IN", quantity: opening, quantityAfter: opening, reservedAfter: 0, reason: "Opening stock", actorId: admin.id, createdAt: p.createdAt } });
    const sales = await prisma.orderItem.findMany({ where: { productId: p.id, order: { paidAt: { not: null } } }, include: { order: { select: { reference: true, paidAt: true, status: true, cancelledAt: true } } }, orderBy: { order: { paidAt: "asc" } } });
    let qty = opening;
    const moves: Prisma.InventoryMovementCreateManyInput[] = [];
    for (const s of sales) {
      qty -= s.quantity;
      moves.push({ productId: p.id, type: "SALE", quantity: -s.quantity, quantityAfter: qty, reservedAfter: 0, reason: "Sold", reference: s.order.reference, createdAt: s.order.paidAt! });
      if (s.order.status === "CANCELLED" && s.order.cancelledAt) {
        qty += s.quantity;
        moves.push({ productId: p.id, type: "RETURN", quantity: s.quantity, quantityAfter: qty, reservedAfter: 0, reason: "Order cancelled", reference: s.order.reference, createdAt: s.order.cancelledAt });
      }
    }
    if (moves.length) await prisma.inventoryMovement.createMany({ data: moves });
    if (qty !== current) {
      await prisma.inventoryMovement.create({ data: { productId: p.id, type: "ADJUSTMENT", quantity: current - qty, quantityAfter: current, reservedAfter: Math.min(res, current), reason: "Stock count reconciliation", actorId: admin.id, createdAt: addDays(NOW, -1) } });
    }
    await prisma.product.update({ where: { id: p.id }, data: { soldCount: Math.max(p.sold, 0), viewCount: Math.max(p.sold, 0) * int(8, 25) + int(20, 200) } });
  }

  const wallets = await prisma.wallet.findMany();
  for (const w of wallets) {
    const rows = (walletTx as (Prisma.WalletTransactionCreateManyInput & { _userId: string })[]).filter((t) => t._userId === w.userId).sort((a, b) => +new Date(a.createdAt as Date) - +new Date(b.createdAt as Date));
    let bal = 0;
    const ledger: Prisma.WalletTransactionCreateManyInput[] = [];
    if (w.userId === demoCust.id) {
      const fund = await prisma.payment.create({ data: { reference: `TXN-${ymd(addDays(NOW, -50))}-${code(10)}`, userId: w.userId, purpose: "WALLET_FUNDING", method: "BANK_TRANSFER", status: "SUCCESSFUL", amount: 250000, idempotencyKey: `seed-fund-${code(12)}`, metadata: { bankName: "Wema Bank (Simulated)" }, createdAt: addDays(NOW, -50), completedAt: addDays(NOW, -50) } });
      rows.unshift({ walletId: "", type: "CREDIT", category: "FUNDING", amount: 250000, balanceBefore: 0, balanceAfter: 0, reference: `WTX-${code(12)}`, paymentId: fund.id, description: "Wallet funding via bank transfer", createdAt: addDays(NOW, -50), _userId: w.userId } as never);
    }
    for (const t of rows) {
      const before = bal;
      bal += t.type === "CREDIT" ? t.amount : -t.amount;
      const { _userId: _ignored, ...rest } = t;
      void _ignored;
      ledger.push({ ...rest, walletId: w.id, balanceBefore: before, balanceAfter: bal });
    }
    if (ledger.length) await prisma.walletTransaction.createMany({ data: ledger });
    await prisma.wallet.update({ where: { id: w.id }, data: { balance: bal } });
  }

  // Ratings come from published reviews only.
  for (const p of catalogue) {
    const agg = await prisma.review.aggregate({ where: { productId: p.id, status: "PUBLISHED" }, _avg: { rating: true }, _count: { _all: true } });
    await prisma.product.update({ where: { id: p.id }, data: { rating: agg._avg.rating ?? 0, reviewCount: agg._count._all } });
  }

  console.log("Seeding open refund requests…");
  const deliveredRecent = orders.filter((o) => o.status === "DELIVERED" && o.deliveredAt && NOW.getTime() - o.deliveredAt.getTime() < 10 * 86400_000 && o.userId !== demoCust.id && o.paymentId);
  for (const [i, o] of deliveredRecent.slice(0, 4).entries()) {
    const item = o.items[0];
    const status = (["REQUESTED", "UNDER_REVIEW", "REQUESTED", "REJECTED"] as const)[i];
    const amount = Math.round(item.unitPrice * item.quantity * 1.075);
    const at = addDays(o.deliveredAt!, 1);
    const r = await prisma.refund.create({ data: { reference: `RFD-${ymd(at)}-${code(6)}`, orderId: o.id, paymentId: o.paymentId!, orderItemId: item.id, quantity: item.quantity, userId: o.userId, amount: Math.min(amount, o.total), reason: (["PRODUCT_DAMAGED", "QUALITY_ISSUE", "WRONG_PRODUCT", "OTHER"] as const)[i], description: ["Screen has a dead pixel line on arrival.", "Stitching came apart after one wash.", "Received the wrong size.", "No longer needed it."][i], status, createdAt: at, ...(status === "REJECTED" ? { reviewedById: admin.id, reviewedAt: addDays(at, 0.5), adminNotes: "Outside our return policy: item was used." } : status === "UNDER_REVIEW" ? { reviewedById: admin.id, reviewedAt: addDays(at, 0.2) } : {}) } });
    await prisma.refundEvent.create({ data: { refundId: r.id, status: "REQUESTED", actorId: o.userId, createdAt: at } });
    if (status !== "REQUESTED") await prisma.refundEvent.create({ data: { refundId: r.id, status, actorId: admin.id, note: status === "REJECTED" ? "Outside our return policy: item was used." : undefined, createdAt: addDays(at, 0.3) } });
    if (status !== "REJECTED") {
      await prisma.order.update({ where: { id: o.id }, data: { status: "REFUND_REQUESTED" } });
      await prisma.orderStatusHistory.create({ data: { orderId: o.id, status: "REFUND_REQUESTED", note: `Refund ${r.reference} requested`, actorId: o.userId, createdAt: at } });
    }
  }

  console.log("Seeding support tickets…");
  const ticketSpecs = [
    { cust: 0, category: "DELIVERY", subject: "When will my Galaxy S10 arrive?", description: "My order shows shipped three days ago but the tracking hasn't updated since. Can you check with the courier?", status: "AWAITING_CUSTOMER", priority: "MEDIUM", reply: "Hi Amaka, I've contacted GIG Logistics — your parcel is at the Lekki hub and should be delivered within 24 hours. Can you confirm the delivery phone number is still correct?", note: "Courier confirmed parcel at Lekki hub." },
    { cust: 2, category: "PAYMENT", subject: "Charged but order not confirmed", description: "I paid with my card and got a debit alert but the order still says awaiting payment. Please help, I don't want to pay twice.", status: "OPEN", priority: "HIGH" },
    { cust: 3, category: "REFUND", subject: "Refund not received after approval", description: "My refund was approved two days ago but I haven't seen it in my account. How long does it take?", status: "IN_PROGRESS", priority: "MEDIUM", reply: "Thanks Ibrahim — refunds to cards can take 3-5 business days to reflect. I've confirmed the refund was processed on our side.", note: "Refund status COMPLETED in system; waiting on bank." },
    { cust: 4, category: "ACCOUNT_LOGIN", subject: "Can't log in after password reset", description: "I reset my password but now it says my account is locked. I need access to track an order.", status: "ESCALATED", priority: "HIGH", note: "Escalated: possible lockout loop, needs engineering check." },
    { cust: 5, category: "PRODUCT_COMPLAINT", subject: "Blender jar is cracked", description: "The blender arrived with a crack on the jar. I've attached a photo. I'd like a replacement please.", status: "RESOLVED", priority: "MEDIUM", reply: "We're sorry about that! A replacement jar has been dispatched and should arrive in 2 days.", resolution: "Replacement jar dispatched via Kwik Delivery.", rating: 5 },
    { cust: 6, category: "GENERAL", subject: "Do you deliver to Kano?", description: "I'd like to know if you deliver to Kano and how long it takes for standard delivery.", status: "CLOSED", priority: "LOW", reply: "Yes! We deliver to all 36 states and the FCT. Standard delivery to Kano takes 3-5 business days.", resolution: "Answered delivery coverage question.", rating: 4 },
    { cust: 7, category: "TECHNICAL", subject: "Checkout page keeps loading", description: "When I click Place order the page keeps spinning and nothing happens. I tried twice on Chrome.", status: "OPEN", priority: "MEDIUM" },
    { cust: 8, category: "ORDER", subject: "Wrong item in my order", description: "I ordered the black handbag but received the blue one. Can you swap it?", status: "IN_PROGRESS", priority: "MEDIUM", reply: "Hi Kemi, sorry for the mix-up. Please keep the item in its packaging; our rider will collect it tomorrow and bring the correct one." },
  ] as const;
  for (const [i, t] of ticketSpecs.entries()) {
    const cust = customers[t.cust];
    const custOrder = orders.find((o) => o.userId === cust.id && (t.category !== "DELIVERY" || o.status === "SHIPPED")) ?? orders.find((o) => o.userId === cust.id);
    const createdAt = addDays(NOW, -(8 - i) + rand() * 0.5);
    const agent = agents[i % agents.length];
    const ticket = await prisma.supportTicket.create({
      data: {
        reference: `TCK-${code(8)}`, userId: cust.id, category: t.category, subject: t.subject, description: t.description, priority: t.priority, status: t.status,
        assignedAgentId: t.status === "OPEN" && i === 1 ? null : agent.id, orderId: custOrder?.id, paymentId: custOrder?.paymentId,
        createdAt, lastActivityAt: addDays(createdAt, 0.4),
        ...("resolution" in t ? { resolutionNote: t.resolution, resolvedAt: addDays(createdAt, 0.5), satisfactionRating: t.rating } : {}),
        ...(t.status === "CLOSED" ? { closedAt: addDays(createdAt, 1) } : {}),
        ...(t.status === "ESCALATED" ? { escalatedAt: addDays(createdAt, 0.3) } : {}),
      },
    });
    const msgs: Prisma.SupportMessageCreateManyInput[] = [{ ticketId: ticket.id, authorId: cust.id, body: t.description, kind: "MESSAGE", createdAt }];
    if (ticket.assignedAgentId) msgs.push({ ticketId: ticket.id, body: "Ticket assigned to a support agent", kind: "SYSTEM", createdAt: addMin(createdAt, 1) });
    if ("reply" in t) msgs.push({ ticketId: ticket.id, authorId: agent.id, body: t.reply, kind: "MESSAGE", createdAt: addDays(createdAt, 0.2) });
    if ("note" in t) msgs.push({ ticketId: ticket.id, authorId: agent.id, body: t.note, kind: "INTERNAL_NOTE", createdAt: addDays(createdAt, 0.25) });
    if ("resolution" in t) msgs.push({ ticketId: ticket.id, authorId: agent.id, body: t.resolution, kind: "MESSAGE", createdAt: addDays(createdAt, 0.5) }, { ticketId: ticket.id, body: "Status changed to Resolved", kind: "SYSTEM", authorId: agent.id, createdAt: addDays(createdAt, 0.5) });
    await prisma.supportMessage.createMany({ data: msgs });
    notifRows.push({ userId: cust.id, type: "TICKET_CREATED", title: `Ticket ${ticket.reference} created`, body: `We've received your request "${t.subject}".`, link: `/account/support/${ticket.id}`, createdAt, readAt: createdAt });
    if ("reply" in t) notifRows.push({ userId: cust.id, type: "TICKET_UPDATED", title: `New reply on ${ticket.reference}`, body: t.reply.slice(0, 140), link: `/account/support/${ticket.id}`, createdAt: addDays(createdAt, 0.2) });
  }

  console.log("Seeding notifications and audit trail…");
  for (const c of customers) {
    notifRows.push({ userId: c.id, type: "REGISTRATION", title: "Welcome to CommerceLab", body: "Your account has been created.", link: "/account", createdAt: c.createdAt, readAt: addMin(c.createdAt, 5) });
    notifRows.push({ userId: c.id, type: "PROMOTION", title: "Phone upgrade season", body: "Take 15% off smartphones with code PHONES15.", link: "/categories/mobile-phones", createdAt: addDays(NOW, -2) });
    auditRows.push({ actorId: c.id, actorRole: "CUSTOMER", action: "auth.register", entityType: "User", entityId: c.id, createdAt: c.createdAt, ipAddress: `102.89.${int(1, 254)}.${int(1, 254)}`, userAgent: "Mozilla/5.0 (Linux; Android 13) Chrome/120" });
    for (let k = 0; k < int(2, 6); k++) {
      const at = addDays(NOW, -int(0, 40));
      if (at > c.createdAt) auditRows.push({ actorId: c.id, actorRole: "CUSTOMER", action: "auth.login", entityType: "User", entityId: c.id, createdAt: at, ipAddress: `102.89.${int(1, 254)}.${int(1, 254)}`, userAgent: pick(["Mozilla/5.0 (iPhone; CPU iPhone OS 17_0) Safari/604.1", "Mozilla/5.0 (Windows NT 10.0) Chrome/120", "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) Safari/605.1"]) });
    }
  }
  auditRows.push(
    { actorId: customers[4].id, actorRole: "CUSTOMER", action: "auth.login", entityType: "User", entityId: customers[4].id, result: "FAILURE", metadata: { reason: "bad_password" }, createdAt: addDays(NOW, -4) },
    { actorId: admin.id, actorRole: "ADMIN", action: "discount.created", entityType: "Discount", entityId: discounts.PHONES15.id, metadata: { code: "PHONES15" }, createdAt: addDays(NOW, -30) },
    { actorId: admin.id, actorRole: "ADMIN", action: "product.updated", entityType: "Product", entityId: catalogue[0].id, metadata: { sku: catalogue[0].sku, changes: { price: { from: catalogue[0].price + 50000, to: catalogue[0].price } } }, createdAt: addDays(NOW, -12) },
  );
  await prisma.notification.createMany({ data: notifRows });
  await prisma.auditLog.createMany({ data: auditRows });

  const counts = await Promise.all([prisma.product.count(), prisma.category.count(), prisma.user.count({ where: { role: { name: "CUSTOMER" } } }), prisma.order.count(), prisma.payment.count(), prisma.refund.count(), prisma.supportTicket.count(), prisma.review.count(), prisma.discount.count(), prisma.notification.count()]);
  console.log(`Done: ${counts[0]} products, ${counts[1]} categories, ${counts[2]} customers, ${counts[3]} orders, ${counts[4]} payments, ${counts[5]} refunds, ${counts[6]} tickets, ${counts[7]} reviews, ${counts[8]} discounts, ${counts[9]} notifications.`);
  console.log(`Demo password for customer@ / admin@ / support@commercelab.demo: ${DEMO_PASSWORD}`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

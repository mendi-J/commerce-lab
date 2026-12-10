import "server-only";
import type { DeliveryMethod, Discount, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { conflict, notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { getSetting, type DeliverySettings } from "@/lib/settings";
import { parse } from "@/lib/validation";

export type PricedLine = { productId: string; categoryId: string; unitPrice: number; quantity: number };

export type Totals = {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  tax: number;
  total: number;
  vatRate: number;
  freeDeliveryApplied: boolean;
};

export type DiscountCheck =
  | { ok: true; discount: Discount; amount: number; eligibleSubtotal: number }
  | { ok: false; code: string; reason: string };

/** Pure discount calculation, shared by cart, checkout and tests. */
export function discountAmount(d: Pick<Discount, "type" | "value" | "scope" | "productId" | "categoryId" | "maxDiscount">, lines: PricedLine[]) {
  const eligible = lines.filter(
    (l) => d.scope === "ORDER" || (d.scope === "PRODUCT" && l.productId === d.productId) || (d.scope === "CATEGORY" && l.categoryId === d.categoryId),
  );
  const eligibleSubtotal = eligible.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  let amount = d.type === "PERCENTAGE" ? Math.round((eligibleSubtotal * d.value) / 100) : d.value;
  if (d.maxDiscount != null) amount = Math.min(amount, d.maxDiscount);
  return { amount: Math.max(0, Math.min(amount, eligibleSubtotal)), eligibleSubtotal };
}

/** Pure totals calculation. VAT applies to the discounted goods value (delivery is VAT-exempt here). */
export function computeTotals(input: {
  lines: PricedLine[];
  discount: number;
  deliveryMethod: DeliveryMethod;
  delivery: DeliverySettings;
  vatRate: number;
}): Totals {
  const subtotal = input.lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const discount = Math.min(input.discount, subtotal);
  const opt = input.delivery[input.deliveryMethod];
  const freeDeliveryApplied =
    input.deliveryMethod === "STANDARD" && subtotal - discount >= input.delivery.freeDeliveryThreshold && subtotal > 0;
  const deliveryFee = subtotal === 0 || freeDeliveryApplied ? 0 : opt.fee;
  const tax = Math.round(((subtotal - discount) * input.vatRate) / 100);
  return { subtotal, discount, deliveryFee, tax, total: subtotal - discount + deliveryFee + tax, vatRate: input.vatRate, freeDeliveryApplied };
}

export async function pricingContext() {
  const [delivery, commerce] = await Promise.all([getSetting("delivery"), getSetting("commerce")]);
  return { delivery, vatRate: commerce.vatRate, commerce };
}

export async function checkDiscount(code: string, lines: PricedLine[], userId: string | null, tx: Tx = prisma): Promise<DiscountCheck> {
  const d = await tx.discount.findUnique({ where: { code: code.trim().toUpperCase() } });
  const now = Date.now();
  if (!d || !d.isActive) return { ok: false, code: "DISCOUNT_INVALID", reason: "This discount code is not valid" };
  if (d.startsAt.getTime() > now) return { ok: false, code: "DISCOUNT_NOT_STARTED", reason: "This discount code isn't active yet" };
  if (d.expiresAt && d.expiresAt.getTime() < now) return { ok: false, code: "DISCOUNT_EXPIRED", reason: "This discount code has expired" };
  if (d.usageLimit != null && d.usedCount >= d.usageLimit) return { ok: false, code: "DISCOUNT_EXHAUSTED", reason: "This discount code has reached its usage limit" };
  if (d.perCustomerLimit != null && userId) {
    const used = await tx.discountUsage.count({ where: { discountId: d.id, userId } });
    if (used >= d.perCustomerLimit) return { ok: false, code: "DISCOUNT_ALREADY_USED", reason: "You've already used this discount code" };
  }
  const subtotal = lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  if (subtotal < d.minPurchase) {
    return { ok: false, code: "DISCOUNT_MIN_PURCHASE", reason: `Spend at least ₦${d.minPurchase.toLocaleString("en-NG")} to use this code` };
  }
  const { amount, eligibleSubtotal } = discountAmount(d, lines);
  if (eligibleSubtotal === 0) {
    return { ok: false, code: "DISCOUNT_NOT_APPLICABLE", reason: d.scope === "PRODUCT" ? "This code applies to a product that isn't in your cart" : "This code applies to a category that isn't in your cart" };
  }
  return { ok: true, discount: d, amount, eligibleSubtotal };
}

// ───────────── Administration ─────────────

export const discountInputSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,24}$/, "Code: 3-24 letters, digits, dashes or underscores"),
    description: z.string().trim().min(3, "Description is required").max(200),
    type: z.enum(["PERCENTAGE", "FIXED"]),
    value: z.coerce.number().int().min(1, "Value must be at least 1"),
    scope: z.enum(["ORDER", "PRODUCT", "CATEGORY"]).default("ORDER"),
    productId: z.string().optional().nullable(),
    categoryId: z.string().optional().nullable(),
    minPurchase: z.coerce.number().int().min(0).default(0),
    maxDiscount: z.coerce.number().int().min(1).optional().nullable(),
    usageLimit: z.coerce.number().int().min(1).optional().nullable(),
    perCustomerLimit: z.coerce.number().int().min(1).optional().nullable(),
    startsAt: z.coerce.date().optional(),
    expiresAt: z.coerce.date().optional().nullable(),
    isActive: z.boolean().default(true),
    showAsBanner: z.boolean().default(false),
    bannerText: z.string().trim().max(120).optional().nullable(),
  })
  .refine((d) => d.type !== "PERCENTAGE" || d.value <= 100, { path: ["value"], message: "Percentage can't exceed 100" })
  .refine((d) => d.scope !== "PRODUCT" || !!d.productId, { path: ["productId"], message: "Choose the product this code applies to" })
  .refine((d) => d.scope !== "CATEGORY" || !!d.categoryId, { path: ["categoryId"], message: "Choose the category this code applies to" })
  .refine((d) => !d.expiresAt || !d.startsAt || d.expiresAt > d.startsAt, { path: ["expiresAt"], message: "Expiry must be after the start date" })
  .refine((d) => !d.showAsBanner || !!d.bannerText, { path: ["bannerText"], message: "Banner text is required for banners" });

type Actor = { id: string; role: string };

function normalise(d: z.output<typeof discountInputSchema>): Prisma.DiscountUncheckedCreateInput {
  return {
    ...d,
    productId: d.scope === "PRODUCT" ? d.productId : null,
    categoryId: d.scope === "CATEGORY" ? d.categoryId : null,
    startsAt: d.startsAt ?? new Date(),
    expiresAt: d.expiresAt ?? null,
    maxDiscount: d.maxDiscount ?? null,
    usageLimit: d.usageLimit ?? null,
    perCustomerLimit: d.perCustomerLimit ?? null,
    bannerText: d.bannerText ?? null,
  };
}

export async function createDiscount(actor: Actor, input: unknown) {
  const d = parse(discountInputSchema, input);
  if (await prisma.discount.findUnique({ where: { code: d.code } })) {
    throw conflict("That code already exists", "DISCOUNT_EXISTS", { fields: { code: "That code already exists" } });
  }
  const created = await prisma.discount.create({ data: normalise(d) });
  await audit({ actor, action: "discount.created", entityType: "Discount", entityId: created.id, metadata: { code: created.code } });
  return created;
}

export async function updateDiscount(actor: Actor, id: string, input: unknown) {
  const d = parse(discountInputSchema, input);
  const existing = await prisma.discount.findUnique({ where: { id } });
  if (!existing) throw notFound("Discount");
  const clash = await prisma.discount.findUnique({ where: { code: d.code } });
  if (clash && clash.id !== id) throw conflict("That code already exists", "DISCOUNT_EXISTS", { fields: { code: "That code already exists" } });
  const updated = await prisma.discount.update({ where: { id }, data: normalise(d) });
  await audit({ actor, action: "discount.updated", entityType: "Discount", entityId: id, metadata: { code: updated.code } });
  return updated;
}

export async function setDiscountActive(actor: Actor, id: string, isActive: boolean) {
  const updated = await prisma.discount.update({ where: { id }, data: { isActive } });
  await audit({ actor, action: isActive ? "discount.activated" : "discount.deactivated", entityType: "Discount", entityId: id, metadata: { code: updated.code } });
  return updated;
}

export async function listDiscounts(opts: { q?: string; status?: "active" | "inactive" | "expired"; page: number; pageSize: number }) {
  const now = new Date();
  // Each condition is its own AND clause so the search and "active" filters can both use OR.
  const and: Prisma.DiscountWhereInput[] = [];
  if (opts.q) and.push({ OR: [{ code: { contains: opts.q, mode: "insensitive" } }, { description: { contains: opts.q, mode: "insensitive" } }] });
  if (opts.status === "active") and.push({ isActive: true, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });
  if (opts.status === "inactive") and.push({ isActive: false });
  if (opts.status === "expired") and.push({ expiresAt: { lte: now } });
  const where: Prisma.DiscountWhereInput = { AND: and };
  const [items, total] = await Promise.all([
    prisma.discount.findMany({
      where,
      include: { product: { select: { name: true } }, category: { select: { name: true } }, _count: { select: { usages: true } } },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.discount.count({ where }),
  ]);
  return { items, total, page: opts.page, pageSize: opts.pageSize };
}

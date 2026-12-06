import "server-only";
import type { DeliveryMethod, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, conflict, notFound, unprocessable, validationError } from "@/lib/errors";
import { auditAsync } from "@/lib/audit";
import { newToken } from "@/lib/auth/tokens";
import { parse } from "@/lib/validation";
import { available } from "./inventory";
import { checkDiscount, computeTotals, pricingContext, type PricedLine } from "./pricing";

export const CART_COOKIE = "cl_cart";
export type CartOwner = { userId: string } | { guestToken: string };

const itemInclude = {
  product: {
    include: {
      images: { orderBy: { sortOrder: "asc" as const }, take: 1 },
      inventory: true,
      category: { select: { id: true, name: true, slug: true, isActive: true } },
    },
  },
} satisfies Prisma.CartItemInclude;

type ItemRow = Prisma.CartItemGetPayload<{ include: typeof itemInclude }>;

const ownerWhere = (o: CartOwner) => ("userId" in o ? { userId: o.userId } : { guestToken: o.guestToken });

export async function findCart(owner: CartOwner) {
  return prisma.cart.findUnique({ where: ownerWhere(owner) as Prisma.CartWhereUniqueInput });
}

export async function getOrCreateCart(owner: CartOwner) {
  const existing = await findCart(owner);
  if (existing) return existing;
  try {
    return await prisma.cart.create({ data: ownerWhere(owner) });
  } catch {
    // Concurrent request created it first.
    return (await findCart(owner))!;
  }
}

export const newGuestToken = () => newToken();

function lineState(item: ItemRow, maxPerItem: number) {
  const p = item.product;
  const avail = available(p.inventory);
  if (p.status !== "ACTIVE" || !p.category.isActive) {
    return { state: "UNAVAILABLE" as const, available: 0, maxQuantity: 0, message: "This product is no longer available" };
  }
  if (avail <= 0) return { state: "OUT_OF_STOCK" as const, available: 0, maxQuantity: 0, message: "Out of stock" };
  const maxQuantity = Math.min(avail, maxPerItem);
  if (item.quantity > avail) {
    return { state: "INSUFFICIENT_STOCK" as const, available: avail, maxQuantity, message: `Only ${avail} left in stock — reduce the quantity to continue` };
  }
  return { state: "OK" as const, available: avail, maxQuantity, message: avail <= 5 ? `Only ${avail} left` : null };
}

/** Full cart with availability, discount validation and totals. Used by API, pages and checkout. */
export async function getCartView(owner: CartOwner, opts: { deliveryMethod?: DeliveryMethod } = {}) {
  const cart = await findCart(owner);
  const { delivery, vatRate, commerce } = await pricingContext();
  const deliveryMethod = opts.deliveryMethod ?? "STANDARD";
  if (!cart) {
    return {
      id: null, items: [], savedItems: [], itemCount: 0, discountCode: null, discount: null, issues: [] as string[], canCheckout: false,
      totals: computeTotals({ lines: [], discount: 0, deliveryMethod, delivery, vatRate }), deliveryMethod,
      freeDeliveryThreshold: delivery.freeDeliveryThreshold,
    };
  }
  const rows = await prisma.cartItem.findMany({ where: { cartId: cart.id }, include: itemInclude, orderBy: { createdAt: "asc" } });
  const mapped = rows.map((i) => {
    const s = lineState(i, commerce.maxQuantityPerItem);
    return {
      id: i.id,
      productId: i.productId,
      categoryId: i.product.categoryId,
      name: i.product.name,
      slug: i.product.slug,
      brand: i.product.brand,
      sku: i.product.sku,
      image: i.product.images[0]?.url ?? null,
      unitPrice: i.product.effectivePrice,
      originalPrice: i.product.price,
      quantity: i.quantity,
      lineTotal: i.product.effectivePrice * i.quantity,
      savedForLater: i.savedForLater,
      availability: s,
    };
  });
  const active = mapped.filter((i) => !i.savedForLater);
  const purchasable = active.filter((i) => i.availability.state === "OK");
  const lines: PricedLine[] = purchasable.map((i) => ({ productId: i.productId, categoryId: i.categoryId, unitPrice: i.unitPrice, quantity: i.quantity }));
  let discount: { code: string; amount: number; ok: boolean; reason?: string; description?: string } | null = null;
  if (cart.discountCode) {
    const res = await checkDiscount(cart.discountCode, lines, "userId" in owner ? owner.userId : null);
    discount = res.ok
      ? { code: res.discount.code, amount: res.amount, ok: true, description: res.discount.description }
      : { code: cart.discountCode, amount: 0, ok: false, reason: res.reason };
  }
  const totals = computeTotals({ lines, discount: discount?.ok ? discount.amount : 0, deliveryMethod, delivery, vatRate });
  const issues = active.filter((i) => i.availability.state !== "OK").map((i) => `${i.name}: ${i.availability.message}`);
  return {
    id: cart.id,
    items: active,
    savedItems: mapped.filter((i) => i.savedForLater),
    itemCount: active.reduce((s, i) => s + i.quantity, 0),
    discountCode: cart.discountCode,
    discount,
    totals,
    deliveryMethod,
    freeDeliveryThreshold: delivery.freeDeliveryThreshold,
    issues,
    canCheckout: purchasable.length > 0 && issues.length === 0,
  };
}
export type CartView = Awaited<ReturnType<typeof getCartView>>;

export async function cartCount(owner: CartOwner | null) {
  if (!owner) return 0;
  const cart = await findCart(owner);
  if (!cart) return 0;
  const agg = await prisma.cartItem.aggregate({ where: { cartId: cart.id, savedForLater: false }, _sum: { quantity: true } });
  return agg._sum.quantity ?? 0;
}

async function assertPurchasable(productId: string, quantity: number) {
  const { commerce } = await pricingContext();
  const p = await prisma.product.findUnique({ where: { id: productId }, include: { inventory: true, category: true } });
  if (!p || p.status !== "ACTIVE" || !p.category.isActive) throw unprocessable("This product is not available for purchase", "PRODUCT_UNAVAILABLE");
  const avail = available(p.inventory);
  if (avail <= 0) throw conflict(`${p.name} is out of stock`, "OUT_OF_STOCK", { productId, available: 0 });
  if (quantity > commerce.maxQuantityPerItem) {
    throw unprocessable(`You can buy at most ${commerce.maxQuantityPerItem} of each item per order`, "QUANTITY_LIMIT", { max: commerce.maxQuantityPerItem });
  }
  if (quantity > avail) throw conflict(`Only ${avail} of ${p.name} left in stock`, "INSUFFICIENT_STOCK", { productId, available: avail });
  return p;
}

const qtySchema = z.coerce.number().int("Quantity must be a whole number").min(1, "Quantity must be at least 1").max(100);

export async function addItem(owner: CartOwner, input: unknown) {
  const { productId, quantity } = parse(z.object({ productId: z.string().min(1), quantity: qtySchema.default(1) }), input);
  const cart = await getOrCreateCart(owner);
  const existing = await prisma.cartItem.findUnique({ where: { cartId_productId: { cartId: cart.id, productId } } });
  const newQty = (existing && !existing.savedForLater ? existing.quantity : 0) + quantity;
  const product = await assertPurchasable(productId, newQty);
  await prisma.cartItem.upsert({
    where: { cartId_productId: { cartId: cart.id, productId } },
    create: { cartId: cart.id, productId, quantity },
    update: { quantity: newQty, savedForLater: false },
  });
  if ("userId" in owner) {
    auditAsync({ actor: { id: owner.userId, role: "CUSTOMER" }, action: "cart.item_added", entityType: "Cart", entityId: cart.id, metadata: { productId, sku: product.sku, quantity } });
  }
  return getCartView(owner);
}

async function ownedItem(owner: CartOwner, itemId: string) {
  const cart = await findCart(owner);
  const item = cart ? await prisma.cartItem.findFirst({ where: { id: itemId, cartId: cart.id } }) : null;
  if (!cart || !item) throw notFound("Cart item");
  return { cart, item };
}

export async function updateItem(owner: CartOwner, itemId: string, input: unknown) {
  const data = parse(z.object({ quantity: qtySchema.optional(), savedForLater: z.boolean().optional() }), input);
  const { cart, item } = await ownedItem(owner, itemId);
  if (data.quantity === undefined && data.savedForLater === undefined) throw validationError({ quantity: "Nothing to update" });
  const savedForLater = data.savedForLater ?? item.savedForLater;
  const quantity = data.quantity ?? item.quantity;
  // Saved-for-later items don't hold stock, so only validate when the item is (or returns to) the active cart.
  if (!savedForLater) await assertPurchasable(item.productId, quantity);
  await prisma.cartItem.update({ where: { id: item.id }, data: { quantity, savedForLater } });
  if ("userId" in owner) {
    auditAsync({ actor: { id: owner.userId, role: "CUSTOMER" }, action: "cart.item_updated", entityType: "Cart", entityId: cart.id, metadata: { productId: item.productId, quantity, savedForLater } });
  }
  return getCartView(owner);
}

export async function removeItem(owner: CartOwner, itemId: string) {
  const { cart, item } = await ownedItem(owner, itemId);
  await prisma.cartItem.delete({ where: { id: item.id } });
  if ("userId" in owner) {
    auditAsync({ actor: { id: owner.userId, role: "CUSTOMER" }, action: "cart.item_removed", entityType: "Cart", entityId: cart.id, metadata: { productId: item.productId } });
  }
  return getCartView(owner);
}

export async function clearCart(owner: CartOwner) {
  const cart = await findCart(owner);
  if (cart) {
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id, savedForLater: false } });
    await prisma.cart.update({ where: { id: cart.id }, data: { discountCode: null } });
  }
  return getCartView(owner);
}

export async function applyDiscountCode(owner: CartOwner, input: unknown) {
  const { code } = parse(z.object({ code: z.string().trim().min(1, "Enter a discount code").max(24) }), input);
  const cart = await getOrCreateCart(owner);
  const view = await getCartView(owner);
  const lines = view.items
    .filter((i) => i.availability.state === "OK")
    .map((i) => ({ productId: i.productId, categoryId: i.categoryId, unitPrice: i.unitPrice, quantity: i.quantity }));
  if (lines.length === 0) throw unprocessable("Add items to your cart before applying a code", "CART_EMPTY");
  const res = await checkDiscount(code, lines, "userId" in owner ? owner.userId : null);
  if (!res.ok) throw new AppError(422, res.code, res.reason, { fields: { code: res.reason } });
  await prisma.cart.update({ where: { id: cart.id }, data: { discountCode: res.discount.code } });
  return getCartView(owner);
}

export async function removeDiscountCode(owner: CartOwner) {
  const cart = await findCart(owner);
  if (cart) await prisma.cart.update({ where: { id: cart.id }, data: { discountCode: null } });
  return getCartView(owner);
}

/**
 * On sign-in, guest cart items are merged into the customer's saved cart (quantities summed,
 * capped by stock and per-item limits) so nothing added before logging in is lost.
 */
export async function mergeGuestCart(guestToken: string | undefined, userId: string) {
  if (!guestToken) return;
  const guest = await prisma.cart.findUnique({ where: { guestToken }, include: { items: { include: { product: { include: { inventory: true } } } } } });
  if (!guest) return;
  const { commerce } = await pricingContext();
  const userCart = await getOrCreateCart({ userId });
  for (const gi of guest.items) {
    const existing = await prisma.cartItem.findUnique({ where: { cartId_productId: { cartId: userCart.id, productId: gi.productId } } });
    const cap = Math.max(1, Math.min(commerce.maxQuantityPerItem, available(gi.product.inventory) || gi.quantity));
    const qty = Math.min((existing?.quantity ?? 0) + gi.quantity, cap);
    await prisma.cartItem.upsert({
      where: { cartId_productId: { cartId: userCart.id, productId: gi.productId } },
      create: { cartId: userCart.id, productId: gi.productId, quantity: qty, savedForLater: gi.savedForLater },
      update: { quantity: qty, savedForLater: false },
    });
  }
  if (guest.discountCode && !userCart.discountCode) {
    await prisma.cart.update({ where: { id: userCart.id }, data: { discountCode: guest.discountCode } });
  }
  await prisma.cart.delete({ where: { id: guest.id } });
}

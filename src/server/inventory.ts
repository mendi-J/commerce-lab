import "server-only";
import type { InventoryMovementType, Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { conflict, notFound, unprocessable } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { parse } from "@/lib/validation";

type Actor = { id: string; role: string };
export type StockLine = { productId: string; quantity: number; name?: string };

export const available = (inv: { quantity: number; reserved: number } | null | undefined) =>
  inv ? Math.max(inv.quantity - inv.reserved, 0) : 0;

export function stockState(inv: { quantity: number; reserved: number; lowStockThreshold: number } | null | undefined) {
  const a = available(inv);
  if (a <= 0) return "OUT_OF_STOCK" as const;
  if (inv && a <= inv.lowStockThreshold) return "LOW_STOCK" as const;
  return "IN_STOCK" as const;
}

async function movement(
  tx: Tx,
  data: { productId: string; type: InventoryMovementType; quantity: number; quantityAfter: number; reservedAfter: number; reason?: string; reference?: string; actorId?: string },
) {
  await tx.inventoryMovement.create({ data });
}

type Row = { quantity: number; reserved: number };

/**
 * Atomically reserves stock for an order awaiting payment. All-or-nothing: throws
 * INSUFFICIENT_STOCK (409) naming every short line if any product can't be reserved.
 */
export async function reserveStock(tx: Tx, lines: StockLine[], reference: string) {
  const short: { productId: string; name?: string; requested: number; available: number }[] = [];
  for (const line of lines) {
    const rows = await tx.$queryRaw<Row[]>`
      UPDATE "Inventory" SET "reserved" = "reserved" + ${line.quantity}, "updatedAt" = now()
      WHERE "productId" = ${line.productId} AND "quantity" - "reserved" >= ${line.quantity}
      RETURNING "quantity", "reserved"`;
    if (!rows[0]) {
      const inv = await tx.inventory.findUnique({ where: { productId: line.productId } });
      short.push({ productId: line.productId, name: line.name, requested: line.quantity, available: available(inv) });
      continue;
    }
    await movement(tx, { productId: line.productId, type: "RESERVATION", quantity: 0, quantityAfter: rows[0].quantity, reservedAfter: rows[0].reserved, reference, reason: `Reserved ${line.quantity} for order` });
  }
  if (short.length) {
    throw conflict(
      short.length === 1
        ? `Only ${short[0].available} of ${short[0].name ?? "this product"} left in stock`
        : "Some items in your cart are no longer available in the requested quantity",
      "INSUFFICIENT_STOCK",
      { items: short },
    );
  }
}

/** Returns reserved units to sale (unpaid order cancelled or expired). */
export async function releaseStock(tx: Tx, lines: StockLine[], reference: string, reason = "Reservation released") {
  for (const line of lines) {
    const rows = await tx.$queryRaw<Row[]>`
      UPDATE "Inventory" SET "reserved" = GREATEST("reserved" - ${line.quantity}, 0), "updatedAt" = now()
      WHERE "productId" = ${line.productId} RETURNING "quantity", "reserved"`;
    if (rows[0]) await movement(tx, { productId: line.productId, type: "RELEASE", quantity: 0, quantityAfter: rows[0].quantity, reservedAfter: rows[0].reserved, reference, reason });
  }
}

/** Converts a reservation into a sale once payment succeeds. */
export async function commitSale(tx: Tx, lines: StockLine[], reference: string) {
  for (const line of lines) {
    const rows = await tx.$queryRaw<Row[]>`
      UPDATE "Inventory" SET "quantity" = "quantity" - ${line.quantity}, "reserved" = GREATEST("reserved" - ${line.quantity}, 0), "updatedAt" = now()
      WHERE "productId" = ${line.productId} AND "quantity" >= ${line.quantity}
      RETURNING "quantity", "reserved"`;
    if (!rows[0]) throw conflict("Stock changed while confirming payment", "INVENTORY_CONFLICT", { productId: line.productId });
    await movement(tx, { productId: line.productId, type: "SALE", quantity: -line.quantity, quantityAfter: rows[0].quantity, reservedAfter: rows[0].reserved, reference, reason: "Sold" });
    await tx.product.update({ where: { id: line.productId }, data: { soldCount: { increment: line.quantity } } });
  }
}

/** Puts sold units back on hand (approved cancellation or returned items). */
export async function restock(tx: Tx, lines: StockLine[], reference: string, reason: string, actorId?: string) {
  for (const line of lines) {
    const rows = await tx.$queryRaw<Row[]>`
      UPDATE "Inventory" SET "quantity" = "quantity" + ${line.quantity}, "updatedAt" = now()
      WHERE "productId" = ${line.productId} RETURNING "quantity", "reserved"`;
    if (rows[0]) {
      await movement(tx, { productId: line.productId, type: "RETURN", quantity: line.quantity, quantityAfter: rows[0].quantity, reservedAfter: rows[0].reserved, reference, reason, actorId });
      await tx.product.update({ where: { id: line.productId }, data: { soldCount: { decrement: line.quantity } } });
    }
  }
}

export const adjustSchema = z.object({
  type: z.enum(["STOCK_IN", "STOCK_OUT", "ADJUSTMENT"]),
  /** STOCK_IN/STOCK_OUT: units to add/remove. ADJUSTMENT: the counted on-hand quantity. */
  quantity: z.coerce.number().int().min(0, "Quantity can't be negative").max(100000),
  reason: z.string().trim().min(3, "Give a reason for the change").max(200),
});

export async function adjustStock(actor: Actor, productId: string, input: unknown, meta: { ip?: string | null } = {}) {
  const data = parse(adjustSchema, input);
  if (data.type !== "ADJUSTMENT" && data.quantity === 0) throw unprocessable("Quantity must be at least 1");
  return prisma.$transaction(async (tx) => {
    const inv = await tx.inventory.findUnique({ where: { productId }, include: { product: { select: { name: true, sku: true } } } });
    if (!inv) throw notFound("Inventory record");
    let newQty = inv.quantity;
    if (data.type === "STOCK_IN") newQty += data.quantity;
    if (data.type === "STOCK_OUT") newQty -= data.quantity;
    if (data.type === "ADJUSTMENT") newQty = data.quantity;
    if (newQty < inv.reserved) {
      throw unprocessable(`On-hand stock can't drop below the ${inv.reserved} units reserved by unpaid orders`, "BELOW_RESERVED");
    }
    const delta = newQty - inv.quantity;
    const rows = await tx.$queryRaw<Row[]>`
      UPDATE "Inventory" SET "quantity" = ${newQty}, "updatedAt" = now()
      WHERE "productId" = ${productId} AND "quantity" = ${inv.quantity} RETURNING "quantity", "reserved"`;
    if (!rows[0]) throw conflict("Stock changed while you were editing. Refresh and try again.", "INVENTORY_CONFLICT");
    await movement(tx, { productId, type: data.type, quantity: delta, quantityAfter: rows[0].quantity, reservedAfter: rows[0].reserved, reason: data.reason, actorId: actor.id });
    await audit({ actor, action: "inventory.adjusted", entityType: "Product", entityId: productId, metadata: { sku: inv.product.sku, type: data.type, delta, from: inv.quantity, to: newQty, reason: data.reason }, ip: meta.ip }, tx);
    return { productId, quantity: rows[0].quantity, reserved: rows[0].reserved, available: rows[0].quantity - rows[0].reserved };
  });
}

export async function setThreshold(actor: Actor, productId: string, input: unknown) {
  const { lowStockThreshold } = parse(z.object({ lowStockThreshold: z.coerce.number().int().min(0).max(10000) }), input);
  const inv = await prisma.inventory.update({ where: { productId }, data: { lowStockThreshold } });
  await audit({ actor, action: "inventory.threshold_changed", entityType: "Product", entityId: productId, metadata: { lowStockThreshold } });
  return inv;
}

export async function listInventory(opts: { q?: string; stock?: "low" | "out" | "in"; categoryId?: string; page: number; pageSize: number }) {
  const where: Prisma.ProductWhereInput = {
    status: { not: "ARCHIVED" },
    ...(opts.categoryId ? { categoryId: opts.categoryId } : {}),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { sku: { contains: opts.q, mode: "insensitive" } }, { brand: { contains: opts.q, mode: "insensitive" } }] } : {}),
  };
  // Stock-state filters compare two columns, so resolve matching ids with SQL first.
  if (opts.stock) {
    const cond =
      opts.stock === "out" ? `"quantity" - "reserved" <= 0`
      : opts.stock === "low" ? `"quantity" - "reserved" > 0 AND "quantity" - "reserved" <= "lowStockThreshold"`
      : `"quantity" - "reserved" > "lowStockThreshold"`;
    const ids = await prisma.$queryRawUnsafe<{ productId: string }[]>(`SELECT "productId" FROM "Inventory" WHERE ${cond}`);
    where.id = { in: ids.map((r) => r.productId) };
  }
  const [items, total, summary] = await Promise.all([
    prisma.product.findMany({
      where,
      include: { inventory: true, category: { select: { name: true } }, images: { take: 1, orderBy: { sortOrder: "asc" } } },
      orderBy: { name: "asc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.product.count({ where }),
    inventorySummary(),
  ]);
  return {
    items: items.map((p) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      brand: p.brand,
      status: p.status,
      category: p.category.name,
      image: p.images[0]?.url ?? null,
      quantity: p.inventory?.quantity ?? 0,
      reserved: p.inventory?.reserved ?? 0,
      available: available(p.inventory),
      lowStockThreshold: p.inventory?.lowStockThreshold ?? 0,
      stockState: stockState(p.inventory),
      updatedAt: p.inventory?.updatedAt ?? p.updatedAt,
    })),
    total,
    page: opts.page,
    pageSize: opts.pageSize,
    summary,
  };
}

export async function inventorySummary() {
  const [row] = await prisma.$queryRaw<{ units: bigint; reserved: bigint; low: bigint; out: bigint; value: bigint | null }[]>`
    SELECT COALESCE(SUM(i."quantity"),0) AS units, COALESCE(SUM(i."reserved"),0) AS reserved,
      COUNT(*) FILTER (WHERE i."quantity" - i."reserved" > 0 AND i."quantity" - i."reserved" <= i."lowStockThreshold") AS low,
      COUNT(*) FILTER (WHERE i."quantity" - i."reserved" <= 0) AS out,
      SUM((i."quantity") * p."effectivePrice") AS value
    FROM "Inventory" i JOIN "Product" p ON p.id = i."productId" WHERE p.status <> 'ARCHIVED'`;
  return {
    totalUnits: Number(row.units),
    reservedUnits: Number(row.reserved),
    availableUnits: Number(row.units) - Number(row.reserved),
    lowStock: Number(row.low),
    outOfStock: Number(row.out),
    stockValue: Number(row.value ?? 0),
  };
}

export async function listMovements(opts: { productId?: string; type?: InventoryMovementType; page: number; pageSize: number }) {
  const where: Prisma.InventoryMovementWhereInput = {
    ...(opts.productId ? { productId: opts.productId } : {}),
    ...(opts.type ? { type: opts.type } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.inventoryMovement.findMany({
      where,
      include: { product: { select: { name: true, sku: true } }, actor: { select: { firstName: true, lastName: true } } },
      orderBy: { createdAt: "desc" },
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
    }),
    prisma.inventoryMovement.count({ where }),
  ]);
  return { items, total, page: opts.page, pageSize: opts.pageSize };
}

/** Header details for the movements page when it is filtered to one product. */
export function getProductStockHeader(productId: string) {
  return prisma.product.findUnique({ where: { id: productId }, select: { id: true, name: true, sku: true, inventory: true } });
}

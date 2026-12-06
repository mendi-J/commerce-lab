import "server-only";
import { runInBackground } from "@/lib/background";
import type { Prisma, ProductStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { conflict, notFound, unprocessable } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { parse } from "@/lib/validation";
import { available, stockState } from "./inventory";

type Actor = { id: string; role: string };

const listInclude = {
  category: { select: { id: true, name: true, slug: true } },
  images: { orderBy: { sortOrder: "asc" as const }, take: 2 },
  inventory: true,
} satisfies Prisma.ProductInclude;

type ListProduct = Prisma.ProductGetPayload<{ include: typeof listInclude }>;

export function toProductCard(p: ListProduct) {
  return {
    id: p.id,
    name: p.name,
    slug: p.slug,
    sku: p.sku,
    brand: p.brand,
    price: p.price,
    discountPrice: p.discountPrice,
    effectivePrice: p.effectivePrice,
    discountPercent: p.discountPrice ? Math.round((1 - p.discountPrice / p.price) * 100) : 0,
    rating: Math.round(p.rating * 10) / 10,
    reviewCount: p.reviewCount,
    soldCount: p.soldCount,
    isFeatured: p.isFeatured,
    status: p.status,
    image: p.images[0]?.url ?? null,
    imageAlt: p.images[0]?.alt ?? p.name,
    hoverImage: p.images[1]?.url ?? null,
    category: p.category,
    stock: { state: stockState(p.inventory), available: available(p.inventory) },
    createdAt: p.createdAt,
  };
}
export type ProductCard = ReturnType<typeof toProductCard>;

export const SORTS = {
  relevance: [{ isFeatured: "desc" }, { soldCount: "desc" }],
  popular: [{ soldCount: "desc" }, { rating: "desc" }],
  newest: [{ createdAt: "desc" }],
  price_asc: [{ effectivePrice: "asc" }],
  price_desc: [{ effectivePrice: "desc" }],
  rating: [{ rating: "desc" }, { reviewCount: "desc" }],
} satisfies Record<string, Prisma.ProductOrderByWithRelationInput[]>;
export type SortKey = keyof typeof SORTS;

export const productQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  category: z.string().max(80).optional(),
  brand: z.union([z.string(), z.array(z.string())]).optional().transform((b) => (b === undefined ? [] : Array.isArray(b) ? b : b.split(",").filter(Boolean))),
  minPrice: z.coerce.number().int().min(0).optional(),
  maxPrice: z.coerce.number().int().min(0).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  inStock: z.enum(["true", "false"]).optional(),
  featured: z.enum(["true", "false"]).optional(),
  sort: z.enum(Object.keys(SORTS) as [SortKey, ...SortKey[]]).default("relevance"),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(12),
});
export type ProductQuery = z.input<typeof productQuerySchema>;

function searchWhere(q: string): Prisma.ProductWhereInput {
  const terms = q.split(/\s+/).filter(Boolean).slice(0, 6);
  return {
    AND: terms.map((t) => ({
      OR: [
        { name: { contains: t, mode: "insensitive" } },
        { brand: { contains: t, mode: "insensitive" } },
        { description: { contains: t, mode: "insensitive" } },
        { sku: { equals: t.toUpperCase() } },
        { category: { name: { contains: t, mode: "insensitive" } } },
      ],
    })),
  };
}

export async function listProducts(query: ProductQuery | Record<string, unknown>) {
  const q = parse(productQuerySchema, query);
  const where: Prisma.ProductWhereInput = {
    status: "ACTIVE",
    category: { isActive: true, ...(q.category ? { slug: q.category } : {}) },
    ...(q.brand.length ? { brand: { in: q.brand } } : {}),
    ...(q.minPrice !== undefined || q.maxPrice !== undefined
      ? { effectivePrice: { ...(q.minPrice !== undefined ? { gte: q.minPrice } : {}), ...(q.maxPrice !== undefined ? { lte: q.maxPrice } : {}) } }
      : {}),
    ...(q.minRating ? { rating: { gte: q.minRating } } : {}),
    ...(q.featured === "true" ? { isFeatured: true } : {}),
    ...(q.inStock === "true" ? { inventory: { quantity: { gt: 0 } } } : {}),
    ...(q.q ? searchWhere(q.q) : {}),
  };
  const [rows, total, brandRows, priceAgg] = await Promise.all([
    prisma.product.findMany({ where, include: listInclude, orderBy: [...SORTS[q.sort], { id: "asc" }], skip: (q.page - 1) * q.pageSize, take: q.pageSize }),
    prisma.product.count({ where }),
    prisma.product.groupBy({
      by: ["brand"],
      where: { status: "ACTIVE", category: { isActive: true, ...(q.category ? { slug: q.category } : {}) }, ...(q.q ? searchWhere(q.q) : {}) },
      _count: { _all: true },
      orderBy: { brand: "asc" },
    }),
    prisma.product.aggregate({ where: { status: "ACTIVE", category: { isActive: true } }, _min: { effectivePrice: true }, _max: { effectivePrice: true } }),
  ]);
  let items = rows.map(toProductCard);
  // "In stock" is approximated in SQL (quantity > 0); exclude items fully held by reservations here.
  if (q.inStock === "true") items = items.filter((p) => p.stock.available > 0);
  return {
    items,
    total,
    page: q.page,
    pageSize: q.pageSize,
    totalPages: Math.max(1, Math.ceil(total / q.pageSize)),
    facets: {
      brands: brandRows.map((b) => ({ brand: b.brand, count: b._count._all })),
      priceRange: { min: priceAgg._min.effectivePrice ?? 0, max: priceAgg._max.effectivePrice ?? 0 },
    },
    query: q,
  };
}

export async function getProductBySlug(slug: string, opts: { includeInactive?: boolean } = {}) {
  const p = await prisma.product.findUnique({
    where: { slug },
    include: { category: true, images: { orderBy: { sortOrder: "asc" } }, inventory: true },
  });
  if (!p || (!opts.includeInactive && (p.status !== "ACTIVE" || !p.category.isActive))) throw notFound("Product");
  const [distribution, related] = await Promise.all([
    prisma.review.groupBy({ by: ["rating"], where: { productId: p.id, status: "PUBLISHED" }, _count: { _all: true } }),
    prisma.product.findMany({
      where: { categoryId: p.categoryId, status: "ACTIVE", id: { not: p.id } },
      include: listInclude,
      orderBy: [{ soldCount: "desc" }],
      take: 4,
    }),
  ]);
  return {
    ...toProductCard({ ...p, images: p.images }),
    description: p.description,
    specifications: p.specifications as Record<string, string>,
    images: p.images,
    category: { id: p.category.id, name: p.category.name, slug: p.category.slug },
    updatedAt: p.updatedAt,
    ratingDistribution: [5, 4, 3, 2, 1].map((r) => ({ rating: r, count: distribution.find((d) => d.rating === r)?._count._all ?? 0 })),
    related: related.map(toProductCard),
  };
}

export function recordProductView(productId: string) {
  runInBackground(prisma.product.update({ where: { id: productId }, data: { viewCount: { increment: 1 } } }));
}

export async function listCategories(opts: { includeInactive?: boolean } = {}) {
  const cats = await prisma.category.findMany({
    where: opts.includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { _count: { select: { products: { where: { status: "ACTIVE" } } } } },
  });
  return cats.map((c) => ({ ...c, productCount: c._count.products }));
}

export async function getCategory(slug: string) {
  const c = await prisma.category.findUnique({ where: { slug } });
  if (!c || !c.isActive) throw notFound("Category");
  return c;
}

export async function homepageData() {
  const base = { status: "ACTIVE" as const, category: { isActive: true } };
  const [featured, popular, newest, categories, banners] = await Promise.all([
    prisma.product.findMany({ where: { ...base, isFeatured: true }, include: listInclude, orderBy: { soldCount: "desc" }, take: 8 }),
    prisma.product.findMany({ where: base, include: listInclude, orderBy: [{ soldCount: "desc" }, { rating: "desc" }], take: 8 }),
    prisma.product.findMany({ where: base, include: listInclude, orderBy: { createdAt: "desc" }, take: 8 }),
    listCategories(),
    activeBanners(),
  ]);
  return {
    featured: featured.map(toProductCard),
    popular: popular.map(toProductCard),
    newest: newest.map(toProductCard),
    categories,
    banners,
  };
}

export async function activeBanners() {
  const now = new Date();
  return prisma.discount.findMany({
    where: { showAsBanner: true, isActive: true, startsAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
    select: { id: true, code: true, bannerText: true, description: true, type: true, value: true, expiresAt: true },
    orderBy: { createdAt: "desc" },
    take: 3,
  });
}

// ───────────── Administration ─────────────

const slugify = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80);

export const productInputSchema = z
  .object({
    name: z.string().trim().min(3, "Name must be at least 3 characters").max(140),
    sku: z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{4,32}$/, "SKU: 4-32 letters, digits or dashes"),
    description: z.string().trim().min(20, "Description must be at least 20 characters").max(5000),
    brand: z.string().trim().min(1, "Brand is required").max(60),
    categoryId: z.string().min(1, "Choose a category"),
    price: z.coerce.number().int("Use whole Naira").min(100, "Price must be at least ₦100").max(50_000_000),
    discountPrice: z.coerce.number().int().min(1).optional().nullable(),
    status: z.enum(["ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"]).default("ACTIVE"),
    isFeatured: z.boolean().default(false),
    specifications: z.record(z.string(), z.string().max(200)).default({}),
    images: z.array(z.object({ url: z.string().url("Image URL must be valid").max(1000), alt: z.string().max(140).optional() })).min(1, "Add at least one image").max(8),
    initialStock: z.coerce.number().int().min(0).max(100000).optional(),
    lowStockThreshold: z.coerce.number().int().min(0).max(10000).optional(),
  })
  .refine((d) => !d.discountPrice || d.discountPrice < d.price, { path: ["discountPrice"], message: "Discount price must be lower than the price" });

export async function createProduct(actor: Actor, input: unknown) {
  const d = parse(productInputSchema, input);
  if (!(await prisma.category.findUnique({ where: { id: d.categoryId } }))) throw unprocessable("Category not found", "CATEGORY_NOT_FOUND");
  let slug = slugify(d.name);
  if (await prisma.product.findUnique({ where: { slug } })) slug = `${slug}-${d.sku.toLowerCase()}`;
  if (await prisma.product.findUnique({ where: { sku: d.sku } })) throw conflict("SKU already in use", "SKU_TAKEN", { fields: { sku: "SKU already in use" } });
  return prisma.$transaction(async (tx) => {
    const p = await tx.product.create({
      data: {
        name: d.name, slug, sku: d.sku, description: d.description, brand: d.brand, categoryId: d.categoryId,
        price: d.price, discountPrice: d.discountPrice ?? null, effectivePrice: d.discountPrice ?? d.price,
        status: d.status, isFeatured: d.isFeatured, specifications: d.specifications,
        images: { create: d.images.map((img, i) => ({ url: img.url, alt: img.alt || d.name, sortOrder: i })) },
        inventory: { create: { quantity: d.initialStock ?? 0, lowStockThreshold: d.lowStockThreshold ?? 5 } },
      },
    });
    if (d.initialStock) {
      await tx.inventoryMovement.create({ data: { productId: p.id, type: "STOCK_IN", quantity: d.initialStock, quantityAfter: d.initialStock, reservedAfter: 0, reason: "Initial stock", actorId: actor.id } });
    }
    await audit({ actor, action: "product.created", entityType: "Product", entityId: p.id, metadata: { sku: p.sku, name: p.name, price: p.price } }, tx);
    return p;
  });
}

export async function updateProduct(actor: Actor, id: string, input: unknown) {
  const d = parse(productInputSchema, input);
  const existing = await prisma.product.findUnique({ where: { id } });
  if (!existing) throw notFound("Product");
  const skuOwner = await prisma.product.findUnique({ where: { sku: d.sku } });
  if (skuOwner && skuOwner.id !== id) throw conflict("SKU already in use", "SKU_TAKEN", { fields: { sku: "SKU already in use" } });
  return prisma.$transaction(async (tx) => {
    await tx.productImage.deleteMany({ where: { productId: id } });
    const p = await tx.product.update({
      where: { id },
      data: {
        name: d.name, sku: d.sku, description: d.description, brand: d.brand, categoryId: d.categoryId,
        price: d.price, discountPrice: d.discountPrice ?? null, effectivePrice: d.discountPrice ?? d.price,
        status: d.status, isFeatured: d.isFeatured, specifications: d.specifications,
        images: { create: d.images.map((img, i) => ({ url: img.url, alt: img.alt || d.name, sortOrder: i })) },
      },
    });
    if (d.lowStockThreshold !== undefined) await tx.inventory.update({ where: { productId: id }, data: { lowStockThreshold: d.lowStockThreshold } });
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const k of ["name", "sku", "brand", "categoryId", "price", "discountPrice", "status", "isFeatured"] as const) {
      if (existing[k] !== p[k]) changes[k] = { from: existing[k], to: p[k] };
    }
    await audit({ actor, action: "product.updated", entityType: "Product", entityId: id, metadata: { sku: p.sku, changes } }, tx);
    return p;
  });
}

export async function setProductStatus(actor: Actor, id: string, status: ProductStatus) {
  const p = await prisma.product.update({ where: { id }, data: { status } });
  await audit({ actor, action: "product.status_changed", entityType: "Product", entityId: id, metadata: { sku: p.sku, status } });
  return p;
}

/** Products with order history are archived rather than deleted to keep records intact. */
export async function deleteProduct(actor: Actor, id: string) {
  const p = await prisma.product.findUnique({ where: { id }, include: { _count: { select: { orderItems: true } } } });
  if (!p) throw notFound("Product");
  if (p._count.orderItems > 0) {
    await prisma.product.update({ where: { id }, data: { status: "ARCHIVED", isFeatured: false } });
    await audit({ actor, action: "product.archived", entityType: "Product", entityId: id, metadata: { sku: p.sku, reason: "has_orders" } });
    return { archived: true, deleted: false };
  }
  await prisma.product.delete({ where: { id } });
  await audit({ actor, action: "product.deleted", entityType: "Product", entityId: id, metadata: { sku: p.sku, name: p.name } });
  return { archived: false, deleted: true };
}

export async function adminListProducts(opts: { q?: string; status?: ProductStatus; categoryId?: string; page: number; pageSize: number }) {
  const where: Prisma.ProductWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.categoryId ? { categoryId: opts.categoryId } : {}),
    ...(opts.q ? { OR: [{ name: { contains: opts.q, mode: "insensitive" } }, { sku: { contains: opts.q, mode: "insensitive" } }, { brand: { contains: opts.q, mode: "insensitive" } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    prisma.product.findMany({ where, include: listInclude, orderBy: { updatedAt: "desc" }, skip: (opts.page - 1) * opts.pageSize, take: opts.pageSize }),
    prisma.product.count({ where }),
  ]);
  return { items: rows.map(toProductCard), total, page: opts.page, pageSize: opts.pageSize };
}

export async function adminGetProduct(id: string) {
  const p = await prisma.product.findUnique({ where: { id }, include: { images: { orderBy: { sortOrder: "asc" } }, inventory: true, category: true } });
  if (!p) throw notFound("Product");
  return p;
}

export const categoryInputSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(60),
  description: z.string().trim().max(300).optional().nullable(),
  imageUrl: z.string().url("Image URL must be valid").max(1000).optional().nullable().or(z.literal("")),
  isActive: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
});

export async function createCategory(actor: Actor, input: unknown) {
  const d = parse(categoryInputSchema, input);
  const slug = slugify(d.name);
  if (await prisma.category.findFirst({ where: { OR: [{ name: d.name }, { slug }] } })) {
    throw conflict("A category with this name already exists", "CATEGORY_EXISTS", { fields: { name: "A category with this name already exists" } });
  }
  const c = await prisma.category.create({ data: { ...d, imageUrl: d.imageUrl || null, slug } });
  await audit({ actor, action: "category.created", entityType: "Category", entityId: c.id, metadata: { name: c.name } });
  return c;
}

export async function updateCategory(actor: Actor, id: string, input: unknown) {
  const d = parse(categoryInputSchema, input);
  const clash = await prisma.category.findFirst({ where: { name: d.name, id: { not: id } } });
  if (clash) throw conflict("A category with this name already exists", "CATEGORY_EXISTS", { fields: { name: "A category with this name already exists" } });
  const c = await prisma.category.update({ where: { id }, data: { ...d, imageUrl: d.imageUrl || null } });
  await audit({ actor, action: "category.updated", entityType: "Category", entityId: id, metadata: { name: c.name, isActive: c.isActive } });
  return c;
}

export async function deleteCategory(actor: Actor, id: string) {
  const c = await prisma.category.findUnique({ where: { id }, include: { _count: { select: { products: true } } } });
  if (!c) throw notFound("Category");
  if (c._count.products > 0) {
    throw unprocessable(`This category has ${c._count.products} products. Move them or deactivate the category instead.`, "CATEGORY_NOT_EMPTY");
  }
  await prisma.category.delete({ where: { id } });
  await audit({ actor, action: "category.deleted", entityType: "Category", entityId: id, metadata: { name: c.name } });
  return { deleted: true };
}

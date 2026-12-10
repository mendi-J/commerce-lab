import "server-only";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { parse } from "@/lib/validation";
import { broadcastPromotion } from "@/server/notifications";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

/** Categories with counts across every product status (the storefront helper counts active ones only). */
export async function adminListCategories() {
  const cats = await prisma.category.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { _count: { select: { products: true } } } });
  const active = await prisma.product.groupBy({ by: ["categoryId"], where: { status: "ACTIVE" }, _count: { _all: true } });
  const activeBy = new Map(active.map((a) => [a.categoryId, a._count._all]));
  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    imageUrl: c.imageUrl,
    isActive: c.isActive,
    sortOrder: c.sortOrder,
    productCount: c._count.products,
    activeProductCount: activeBy.get(c.id) ?? 0,
    updatedAt: c.updatedAt,
  }));
}

/** Light option lists for pickers (discount scope, inventory filters). */
export async function catalogOptions() {
  const [categories, products] = await Promise.all([
    prisma.category.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isActive: true } }),
    prisma.product.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { name: "asc" }, select: { id: true, name: true, sku: true } }),
  ]);
  return { categories, products };
}

export const discountFilterSchema = z.object({
  q: z.string().trim().max(60).optional(),
  status: z.enum(["active", "scheduled", "inactive", "expired"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export async function adminListDiscounts(filter: Record<string, unknown>) {
  const f = parse(discountFilterSchema, filter);
  const now = new Date();
  const and: Prisma.DiscountWhereInput[] = [];
  if (f.q) and.push({ OR: [{ code: { contains: f.q, mode: "insensitive" } }, { description: { contains: f.q, mode: "insensitive" } }] });
  if (f.status === "active") and.push({ isActive: true, startsAt: { lte: now }, OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] });
  if (f.status === "scheduled") and.push({ isActive: true, startsAt: { gt: now } });
  if (f.status === "inactive") and.push({ isActive: false });
  if (f.status === "expired") and.push({ expiresAt: { lte: now } });
  const where: Prisma.DiscountWhereInput = and.length ? { AND: and } : {};
  const [items, total, all] = await Promise.all([
    prisma.discount.findMany({
      where,
      include: { product: { select: { id: true, name: true } }, category: { select: { id: true, name: true } }, _count: { select: { usages: true } } },
      orderBy: { createdAt: "desc" },
      skip: (f.page - 1) * f.pageSize,
      take: f.pageSize,
    }),
    prisma.discount.count({ where }),
    prisma.discount.findMany({ select: { isActive: true, startsAt: true, expiresAt: true, showAsBanner: true } }),
  ]);
  const state = (d: { isActive: boolean; startsAt: Date; expiresAt: Date | null }) =>
    d.expiresAt && d.expiresAt <= now ? "EXPIRED" : !d.isActive ? "INACTIVE" : d.startsAt > now ? "SCHEDULED" : "ACTIVE";
  const counts = { ACTIVE: 0, SCHEDULED: 0, INACTIVE: 0, EXPIRED: 0, banners: 0 };
  for (const d of all) {
    counts[state(d)]++;
    if (d.showAsBanner && state(d) === "ACTIVE") counts.banners++;
  }
  const totals = await prisma.discountUsage.aggregate({ _sum: { amount: true }, _count: { _all: true } }).catch(() => null);
  return {
    items: items.map((d) => ({ ...d, state: state(d) })),
    total,
    page: f.page,
    pageSize: f.pageSize,
    counts,
    usage: { redemptions: totals?._count._all ?? 0, discounted: totals?._sum.amount ?? 0 },
  };
}

export async function adminGetDiscount(id: string) {
  const d = await prisma.discount.findUnique({ where: { id } });
  if (!d) throw notFound("Discount");
  return d;
}

export const broadcastSchema = z.object({
  title: z.string().trim().min(3, "Title is required").max(80),
  body: z.string().trim().min(5, "Message is required").max(300),
  link: z
    .string()
    .trim()
    .max(200)
    .regex(/^\/[\w\-/?=&%.]*$/, "Use a path on this site, e.g. /products?sort=discount")
    .optional()
    .or(z.literal("")),
});

export async function sendAnnouncement(actor: Actor, input: unknown, meta: Meta) {
  const d = parse(broadcastSchema, input);
  const res = await broadcastPromotion({ title: d.title, body: d.body, link: d.link || undefined });
  await audit({ actor, action: "admin.promotion_broadcast", entityType: "Notification", metadata: { title: d.title, recipients: res.recipients }, ...meta });
  return res;
}

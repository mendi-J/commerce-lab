import "server-only";
import type { Prisma, ReviewStatus } from "@prisma/client";
import { z } from "zod";
import { prisma, type Tx } from "@/lib/db";
import { conflict, forbidden, notFound, unprocessable } from "@/lib/errors";
import { audit, auditAsync } from "@/lib/audit";
import { parse } from "@/lib/validation";

type Actor = { id: string; role: string };

const EDIT_WINDOW_DAYS = 30;
const AUTO_HIDE_REPORTS = 3;

export const reviewInputSchema = z.object({
  rating: z.coerce.number().int().min(1, "Choose a rating").max(5),
  title: z.string().trim().min(3, "Add a short title").max(100),
  body: z.string().trim().min(10, "Write at least 10 characters").max(2000),
});

/** Recomputes the cached rating and count from published reviews. */
export async function recomputeRating(tx: Tx, productId: string) {
  const agg = await tx.review.aggregate({ where: { productId, status: "PUBLISHED" }, _avg: { rating: true }, _count: { _all: true } });
  await tx.product.update({ where: { id: productId }, data: { rating: agg._avg.rating ?? 0, reviewCount: agg._count._all } });
}

/** A customer may review a product once they have received it (a delivered order containing it). */
export async function reviewEligibility(userId: string | null, productId: string) {
  if (!userId) return { canReview: false, reason: "Sign in to review this product", existingReviewId: null as string | null };
  const [existing, purchase] = await Promise.all([
    prisma.review.findUnique({ where: { productId_userId: { productId, userId } } }),
    prisma.order.findFirst({ where: { userId, status: { in: ["DELIVERED", "REFUNDED", "REFUND_REQUESTED"] }, deliveredAt: { not: null }, items: { some: { productId } } }, orderBy: { deliveredAt: "desc" } }),
  ]);
  if (existing) return { canReview: false, reason: "You've already reviewed this product", existingReviewId: existing.id };
  if (!purchase) return { canReview: false, reason: "Only customers who received this product can review it", existingReviewId: null };
  return { canReview: true, reason: null, existingReviewId: null, orderId: purchase.id };
}

export async function createReview(actor: Actor, productId: string, input: unknown) {
  const data = parse(reviewInputSchema, input);
  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) throw notFound("Product");
  const elig = await reviewEligibility(actor.id, productId);
  if (!elig.canReview) {
    if (elig.existingReviewId) throw conflict(elig.reason!, "ALREADY_REVIEWED", { reviewId: elig.existingReviewId });
    throw forbidden(elig.reason!);
  }
  return prisma.$transaction(async (tx) => {
    const review = await tx.review.create({
      data: { productId, userId: actor.id, orderId: (elig as { orderId?: string }).orderId, rating: data.rating, title: data.title, body: data.body, isVerifiedPurchase: true },
    });
    await recomputeRating(tx, productId);
    await audit({ actor, action: "review.created", entityType: "Review", entityId: review.id, metadata: { productId, rating: data.rating } }, tx);
    return review;
  });
}

export async function updateReview(actor: Actor, reviewId: string, input: unknown) {
  const data = parse(reviewInputSchema, input);
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review || review.userId !== actor.id) throw notFound("Review");
  if (Date.now() - review.createdAt.getTime() > EDIT_WINDOW_DAYS * 86400_000) throw unprocessable(`Reviews can be edited for ${EDIT_WINDOW_DAYS} days`, "EDIT_WINDOW_CLOSED");
  if (review.status === "REJECTED") throw unprocessable("This review was removed by moderators and can't be edited", "REVIEW_REJECTED");
  return prisma.$transaction(async (tx) => {
    const r = await tx.review.update({ where: { id: reviewId }, data: { ...data, editedAt: new Date() } });
    await recomputeRating(tx, review.productId);
    return r;
  });
}

export async function reportReview(actor: Actor, reviewId: string, input: unknown) {
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, "Tell us what's wrong").max(300) }), input);
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review || review.status !== "PUBLISHED") throw notFound("Review");
  if (review.userId === actor.id) throw unprocessable("You can't report your own review", "OWN_REVIEW");
  try {
    await prisma.$transaction(async (tx) => {
      await tx.reviewReport.create({ data: { reviewId, reporterId: actor.id, reason } });
      const r = await tx.review.update({ where: { id: reviewId }, data: { reportCount: { increment: 1 } } });
      // Repeatedly reported reviews are pulled into the moderation queue automatically.
      if (r.reportCount >= AUTO_HIDE_REPORTS && r.status === "PUBLISHED") {
        await tx.review.update({ where: { id: reviewId }, data: { status: "PENDING" } });
        await recomputeRating(tx, r.productId);
      }
    });
  } catch (err) {
    if ((err as { code?: string }).code === "P2002") throw conflict("You've already reported this review", "ALREADY_REPORTED");
    throw err;
  }
  auditAsync({ actor, action: "review.reported", entityType: "Review", entityId: reviewId, metadata: { reason } });
  return { reported: true };
}

export async function listProductReviews(productId: string, opts: { page: number; pageSize: number; rating?: number; sort?: "newest" | "highest" | "lowest" }) {
  const where: Prisma.ReviewWhereInput = { productId, status: "PUBLISHED", ...(opts.rating ? { rating: opts.rating } : {}) };
  const orderBy: Prisma.ReviewOrderByWithRelationInput[] =
    opts.sort === "highest" ? [{ rating: "desc" }, { createdAt: "desc" }] : opts.sort === "lowest" ? [{ rating: "asc" }, { createdAt: "desc" }] : [{ createdAt: "desc" }];
  const [items, total] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy,
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
    }),
    prisma.review.count({ where }),
  ]);
  return {
    items: items.map((r) => ({ ...r, author: `${r.user.firstName} ${r.user.lastName.charAt(0)}.`, user: undefined, authorId: r.user.id })),
    total,
    page: opts.page,
    pageSize: opts.pageSize,
  };
}

export async function moderationQueue(opts: { status?: ReviewStatus; reported?: boolean; q?: string; page: number; pageSize: number }) {
  const where: Prisma.ReviewWhereInput = {
    ...(opts.status ? { status: opts.status } : {}),
    ...(opts.reported ? { reportCount: { gt: 0 } } : {}),
    ...(opts.q ? { OR: [{ title: { contains: opts.q, mode: "insensitive" } }, { body: { contains: opts.q, mode: "insensitive" } }, { product: { name: { contains: opts.q, mode: "insensitive" } } }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy: [{ reportCount: "desc" }, { createdAt: "desc" }],
      skip: (opts.page - 1) * opts.pageSize,
      take: opts.pageSize,
      include: { product: { select: { name: true, slug: true } }, user: { select: { firstName: true, lastName: true, email: true } }, reports: { select: { reason: true, createdAt: true } } },
    }),
    prisma.review.count({ where }),
  ]);
  return { items, total, page: opts.page, pageSize: opts.pageSize };
}

export async function moderateReview(actor: Actor, reviewId: string, input: unknown) {
  const data = parse(z.object({ status: z.enum(["PUBLISHED", "HIDDEN", "REJECTED"]), note: z.string().trim().max(300).optional() }), input);
  const review = await prisma.review.findUnique({ where: { id: reviewId } });
  if (!review) throw notFound("Review");
  return prisma.$transaction(async (tx) => {
    const r = await tx.review.update({
      where: { id: reviewId },
      data: { status: data.status, moderationNote: data.note ?? null, ...(data.status === "PUBLISHED" ? { reportCount: 0 } : {}) },
    });
    if (data.status === "PUBLISHED") await tx.reviewReport.deleteMany({ where: { reviewId } });
    await recomputeRating(tx, review.productId);
    await audit({ actor, action: "admin.review_moderated", entityType: "Review", entityId: reviewId, metadata: { from: review.status, to: data.status, note: data.note } }, tx);
    return r;
  });
}

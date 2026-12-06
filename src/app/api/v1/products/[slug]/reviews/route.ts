import { z } from "zod";
import { route, json } from "@/lib/api";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { parse } from "@/lib/validation";
import { createReview, listProductReviews } from "@/server/reviews";

async function productId(slug: string) {
  const p = await prisma.product.findUnique({ where: { slug }, select: { id: true } });
  if (!p) throw notFound("Product");
  return p.id;
}

const q = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
  rating: z.coerce.number().int().min(1).max(5).optional(),
  sort: z.enum(["newest", "highest", "lowest"]).default("newest"),
});

export const GET = route<{ slug: string }>({}, async (ctx) => listProductReviews(await productId(ctx.params.slug), parse(q, ctx.query)));
export const POST = route<{ slug: string }>({ auth: "required", roles: ["CUSTOMER"], rateLimit: { name: "review", limit: 10, windowSec: 3600, by: "user" } }, async (ctx) =>
  json(await createReview(ctx.actor, await productId(ctx.params.slug), await ctx.body()), { status: 201 }),
);

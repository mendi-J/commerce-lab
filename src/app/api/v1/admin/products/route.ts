import { z } from "zod";
import { route, json } from "@/lib/api";
import { parse, paginationSchema } from "@/lib/validation";
import { adminListProducts, createProduct } from "@/server/catalog";

const filter = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"]).optional(),
  categoryId: z.string().max(64).optional(),
});

export const GET = route({ auth: "required", permission: "catalog.write" }, async (ctx) => adminListProducts(parse(filter, ctx.query)));
export const POST = route({ auth: "required", permission: "catalog.write" }, async (ctx) => json(await createProduct(ctx.actor, await ctx.body()), { status: 201 }));

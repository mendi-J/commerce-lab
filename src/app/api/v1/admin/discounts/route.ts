import { route, json } from "@/lib/api";
import { createDiscount } from "@/server/pricing";
import { adminListDiscounts } from "@/server/admin/catalog";

export const GET = route({ auth: "required", permission: "discounts.write" }, async (ctx) => adminListDiscounts(ctx.query));
export const POST = route({ auth: "required", permission: "discounts.write" }, async (ctx) => json(await createDiscount(ctx.actor, await ctx.body()), { status: 201 }));

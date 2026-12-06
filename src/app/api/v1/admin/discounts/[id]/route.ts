import { route } from "@/lib/api";
import { updateDiscount } from "@/server/pricing";
import { adminGetDiscount } from "@/server/admin/catalog";

export const GET = route<{ id: string }>({ auth: "required", permission: "discounts.write" }, async (ctx) => adminGetDiscount(ctx.params.id));
export const PUT = route<{ id: string }>({ auth: "required", permission: "discounts.write" }, async (ctx) => updateDiscount(ctx.actor, ctx.params.id, await ctx.body()));

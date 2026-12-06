import { route } from "@/lib/api";
import { checkoutPreview } from "@/server/orders";

export const POST = route({ auth: "required", sim: "checkout" }, async (ctx) => checkoutPreview(ctx.user.id, await ctx.body()));

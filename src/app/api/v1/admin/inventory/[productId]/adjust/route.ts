import { route } from "@/lib/api";
import { adjustStock } from "@/server/inventory";

/** Body: { type: "STOCK_IN" | "STOCK_OUT" | "ADJUSTMENT", quantity, reason }. ADJUSTMENT sets the counted on-hand quantity. */
export const POST = route<{ productId: string }>({ auth: "required", permission: "inventory.write" }, async (ctx) =>
  adjustStock(ctx.actor, ctx.params.productId, await ctx.body(), { ip: ctx.ip }),
);

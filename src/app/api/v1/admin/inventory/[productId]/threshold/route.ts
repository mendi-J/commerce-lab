import { route } from "@/lib/api";
import { setThreshold } from "@/server/inventory";

export const PATCH = route<{ productId: string }>({ auth: "required", permission: "inventory.write" }, async (ctx) =>
  setThreshold(ctx.actor, ctx.params.productId, await ctx.body()),
);

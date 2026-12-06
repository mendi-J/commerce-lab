import { route } from "@/lib/api";
import { notFound } from "@/lib/errors";
import { removeItem, updateItem } from "@/server/cart";
import { cartOwner } from "@/server/http";

export const PATCH = route<{ id: string }>({ auth: "optional", sim: "cart" }, async (ctx) => {
  const { owner } = cartOwner(ctx, false);
  if (!owner) throw notFound("Cart item");
  return updateItem(owner, ctx.params.id, await ctx.body());
});
export const DELETE = route<{ id: string }>({ auth: "optional", sim: "cart" }, async (ctx) => {
  const { owner } = cartOwner(ctx, false);
  if (!owner) throw notFound("Cart item");
  return removeItem(owner, ctx.params.id);
});

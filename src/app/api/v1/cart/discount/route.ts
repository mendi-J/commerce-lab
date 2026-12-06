import { route } from "@/lib/api";
import { applyDiscountCode, removeDiscountCode } from "@/server/cart";
import { cartOwner, withGuestCookie } from "@/server/http";
import { json } from "@/lib/api";

export const POST = route({ auth: "optional", rateLimit: { name: "discount", limit: 20, windowSec: 300 } }, async (ctx) => {
  const { owner, newToken } = cartOwner(ctx, true);
  return withGuestCookie(json(await applyDiscountCode(owner!, await ctx.body())), newToken);
});
export const DELETE = route({ auth: "optional" }, async (ctx) => {
  const { owner } = cartOwner(ctx, false);
  return owner ? removeDiscountCode(owner) : null;
});

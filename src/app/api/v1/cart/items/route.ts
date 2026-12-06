import { route, json } from "@/lib/api";
import { addItem } from "@/server/cart";
import { cartOwner, withGuestCookie } from "@/server/http";

export const POST = route({ auth: "optional", sim: "cart", rateLimit: { name: "cart", limit: 120, windowSec: 60 } }, async (ctx) => {
  const { owner, newToken } = cartOwner(ctx, true);
  return withGuestCookie(json(await addItem(owner!, await ctx.body()), { status: 201 }), newToken);
});

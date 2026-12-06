import { NextResponse } from "next/server";
import { z } from "zod";
import { route, json } from "@/lib/api";
import { parse } from "@/lib/validation";
import { clearCart, getCartView } from "@/server/cart";
import { cartOwner } from "@/server/http";

const q = z.object({ deliveryMethod: z.enum(["STANDARD", "EXPRESS", "PICKUP"]).optional() });

export const GET = route({ auth: "optional", sim: "cart" }, async (ctx) => {
  const { owner } = cartOwner(ctx, false);
  if (!owner) return json((await getCartView({ guestToken: "__none__" })));
  return getCartView(owner, parse(q, ctx.query));
});
export const DELETE = route({ auth: "optional", sim: "cart" }, async (ctx) => {
  const { owner } = cartOwner(ctx, false);
  if (!owner) return NextResponse.json({ data: null });
  return clearCart(owner);
});

import { route, json } from "@/lib/api";
import { placeOrder } from "@/server/orders";

export const POST = route({ auth: "required", sim: "checkout", rateLimit: { name: "checkout", limit: 20, windowSec: 300, by: "user" } }, async (ctx) => {
  const { order, duplicate } = await placeOrder(ctx.user.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent });
  return json({ order, duplicate }, { status: duplicate ? 200 : 201 });
});

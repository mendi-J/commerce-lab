import { route } from "@/lib/api";
import { expireStaleOrders, listOrders } from "@/server/orders";

export const GET = route({ auth: "required" }, async (ctx) => {
  await expireStaleOrders();
  return listOrders(ctx.query, { userId: ctx.user.id });
});

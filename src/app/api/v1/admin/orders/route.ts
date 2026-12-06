import { route } from "@/lib/api";
import { expireStaleOrders, listOrders } from "@/server/orders";

export const GET = route({ auth: "required", permission: "orders.read" }, async (ctx) => {
  await expireStaleOrders();
  return listOrders(ctx.query, {});
});

import { route } from "@/lib/api";
import { expireStaleOrders, getOrder, trackingTimeline } from "@/server/orders";

export const GET = route<{ id: string }>({ auth: "required" }, async (ctx) => {
  await expireStaleOrders();
  const order = await getOrder(ctx.params.id, { userId: ctx.user.id });
  return { ...order, tracking: trackingTimeline(order) };
});

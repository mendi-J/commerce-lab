import { route } from "@/lib/api";
import { adminTransitionsFor, getOrder, trackingTimeline } from "@/server/orders";

export const GET = route<{ id: string }>({ auth: "required", permission: "orders.read" }, async (ctx) => {
  const order = await getOrder(ctx.params.id, {});
  return { ...order, allowedTransitions: adminTransitionsFor(order), tracking: trackingTimeline(order) };
});

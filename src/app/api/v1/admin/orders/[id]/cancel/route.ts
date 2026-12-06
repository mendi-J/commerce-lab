import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { cancelOrder } from "@/server/orders";

const schema = z.object({ reason: z.string().trim().min(3, "Give a reason for cancelling").max(300) });

/** Cancels as staff. Paid orders are refunded in full and restocked automatically. */
export const POST = route<{ id: string }>({ auth: "required", permission: "orders.write" }, async (ctx) => {
  const { reason } = parse(schema, await ctx.body());
  return cancelOrder(ctx.actor, ctx.params.id, reason, { ip: ctx.ip, userAgent: ctx.userAgent }, { asStaff: true });
});

import { route } from "@/lib/api";
import { adminUpdateStatus } from "@/server/orders";

/** Body: { status, note?, courier?, trackingNumber? }. SHIPPED needs a tracking number unless the order is a pickup. */
export const POST = route<{ id: string }>({ auth: "required", permission: "orders.write" }, async (ctx) =>
  adminUpdateStatus(ctx.actor, ctx.params.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

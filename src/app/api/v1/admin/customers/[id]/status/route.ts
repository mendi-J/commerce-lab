import { route } from "@/lib/api";
import { changeCustomerStatus } from "@/server/admin/customers";

/** Body: { action: "suspend" | "reactivate" | "approve_deactivation" | "reject_deactivation" } */
export const POST = route<{ id: string }>({ auth: "required", permission: "customers.write" }, async (ctx) =>
  changeCustomerStatus(ctx.actor, ctx.params.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

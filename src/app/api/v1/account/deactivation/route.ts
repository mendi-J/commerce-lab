import { route } from "@/lib/api";
import { cancelDeactivation, requestDeactivation } from "@/server/account";

export const POST = route({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) => requestDeactivation(ctx.actor, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }));
export const DELETE = route({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) => cancelDeactivation(ctx.actor));

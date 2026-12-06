import { route } from "@/lib/api";
import { reopenTicket } from "@/server/support";

export const POST = route<{ id: string }>({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) => reopenTicket(ctx.actor, ctx.params.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }));

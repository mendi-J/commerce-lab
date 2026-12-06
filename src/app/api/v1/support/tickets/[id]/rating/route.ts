import { route } from "@/lib/api";
import { rateTicket } from "@/server/support";

export const POST = route<{ id: string }>({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) => rateTicket(ctx.actor, ctx.params.id, await ctx.body()));

import { route } from "@/lib/api";
import { agentUpdateTicket, getTicket } from "@/server/support";

export const GET = route<{ id: string }>({ auth: "required" }, async (ctx) => getTicket(ctx.actor, ctx.params.id));
export const PATCH = route<{ id: string }>({ auth: "required", permission: "support.write" }, async (ctx) =>
  agentUpdateTicket(ctx.actor, ctx.params.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

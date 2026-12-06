import { route, json } from "@/lib/api";
import { requestRefund } from "@/server/refunds";

export const POST = route<{ id: string }>({ auth: "required", roles: ["CUSTOMER"], rateLimit: { name: "refund", limit: 10, windowSec: 3600, by: "user" } }, async (ctx) =>
  json(await requestRefund(ctx.actor, ctx.params.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }), { status: 201 }),
);

import { route, json } from "@/lib/api";
import { createTicket, listTickets } from "@/server/support";
import { formDataParts } from "@/server/http";

export const GET = route({ auth: "required" }, async (ctx) => listTickets(ctx.actor, ctx.query));
export const POST = route({ auth: "required", roles: ["CUSTOMER"], rateLimit: { name: "ticket", limit: 10, windowSec: 3600, by: "user" } }, async (ctx) => {
  const { fields, files } = await formDataParts(ctx);
  return json(await createTicket(ctx.actor, fields, files, { ip: ctx.ip, userAgent: ctx.userAgent }), { status: 201 });
});

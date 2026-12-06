import { route, json } from "@/lib/api";
import { addMessage } from "@/server/support";
import { formDataParts } from "@/server/http";

export const POST = route<{ id: string }>({ auth: "required", rateLimit: { name: "ticket-msg", limit: 60, windowSec: 600, by: "user" } }, async (ctx) => {
  const { fields, files } = await formDataParts(ctx);
  return json(await addMessage(ctx.actor, ctx.params.id, fields, files, { ip: ctx.ip, userAgent: ctx.userAgent }), { status: 201 });
});

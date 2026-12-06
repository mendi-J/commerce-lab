import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { decideCancellation } from "@/server/orders";

const schema = z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional() });

export const POST = route<{ id: string }>({ auth: "required", permission: "orders.write" }, async (ctx) => {
  const { approve, note } = parse(schema, await ctx.body());
  return decideCancellation(ctx.actor, ctx.params.id, approve, note || undefined, { ip: ctx.ip, userAgent: ctx.userAgent });
});

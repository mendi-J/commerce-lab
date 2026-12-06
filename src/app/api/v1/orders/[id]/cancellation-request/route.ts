import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { requestCancellation } from "@/server/orders";

export const POST = route<{ id: string }>({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) => {
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, "Tell us why you're cancelling").max(300) }), await ctx.body());
  return requestCancellation(ctx.actor, ctx.params.id, reason, { ip: ctx.ip, userAgent: ctx.userAgent });
});

import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { confirmEmailChange } from "@/server/auth";

export const POST = route({ auth: "required" }, async (ctx) => {
  const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }), await ctx.body());
  return confirmEmailChange(ctx.user.id, code, { ip: ctx.ip, userAgent: ctx.userAgent });
});

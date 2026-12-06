import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { sendPhoneVerification, verifyPhone } from "@/server/auth";

export const POST = route({ auth: "required", rateLimit: { name: "phone-verify", limit: 15, windowSec: 600, by: "user" } }, async (ctx) => {
  const data = parse(z.object({ action: z.enum(["send", "verify"]).default("verify"), code: z.string().optional() }), await ctx.body());
  if (data.action === "send") return sendPhoneVerification(ctx.user.id);
  const { code } = parse(z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code") }), data);
  return verifyPhone(ctx.user.id, code);
});

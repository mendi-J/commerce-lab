import { route } from "@/lib/api";
import { forgotPassword } from "@/server/auth";

export const POST = route({ rateLimit: { name: "forgot-password", limit: 5, windowSec: 900 } }, async (ctx) =>
  forgotPassword(await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

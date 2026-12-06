import { route } from "@/lib/api";
import { resetPassword } from "@/server/auth";

export const POST = route({ rateLimit: { name: "reset-password", limit: 10, windowSec: 900 } }, async (ctx) =>
  resetPassword(await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

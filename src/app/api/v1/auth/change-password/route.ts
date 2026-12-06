import { route } from "@/lib/api";
import { changePassword } from "@/server/auth";

export const POST = route({ auth: "required", rateLimit: { name: "change-password", limit: 10, windowSec: 900, by: "user" } }, async (ctx) =>
  changePassword(ctx.user.id, ctx.user.sessionId, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

import { route } from "@/lib/api";
import { updatePhone } from "@/server/account";

export const POST = route({ auth: "required", rateLimit: { name: "phone-update", limit: 5, windowSec: 600, by: "user" } }, async (ctx) =>
  updatePhone(ctx.actor, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

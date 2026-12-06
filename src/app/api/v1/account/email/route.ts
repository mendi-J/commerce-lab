import { route } from "@/lib/api";
import { requestEmailChange } from "@/server/auth";

export const POST = route({ auth: "required", rateLimit: { name: "email-change", limit: 5, windowSec: 900, by: "user" } }, async (ctx) =>
  requestEmailChange(ctx.user.id, await ctx.body()),
);

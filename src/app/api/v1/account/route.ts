import { route } from "@/lib/api";
import { getAccount, updateProfile } from "@/server/account";

export const GET = route({ auth: "required" }, async (ctx) => getAccount(ctx.user.id));
export const PATCH = route({ auth: "required" }, async (ctx) => updateProfile(ctx.actor, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }));

import { route } from "@/lib/api";
import { getAdminSettings, updateAdminSettings } from "@/server/admin/settings";

export const GET = route({ auth: "required", permission: "settings.write" }, async () => getAdminSettings());
export const PUT = route({ auth: "required", permission: "settings.write" }, async (ctx) => updateAdminSettings(ctx.actor, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }));

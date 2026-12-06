import { route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { updateNotificationPrefs } from "@/server/account";
import { resolvePrefs, NOTIFICATION_CATEGORIES } from "@/server/notifications";

export const GET = route({ auth: "required" }, async (ctx) => {
  const p = await prisma.userProfile.findUnique({ where: { userId: ctx.user.id } });
  return { preferences: resolvePrefs(p?.notificationPrefs), categories: NOTIFICATION_CATEGORIES };
});
export const PUT = route({ auth: "required" }, async (ctx) => ({ preferences: await updateNotificationPrefs(ctx.actor, await ctx.body()) }));

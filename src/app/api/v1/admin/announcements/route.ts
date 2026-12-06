import { route } from "@/lib/api";
import { sendAnnouncement } from "@/server/admin/catalog";

/** Sends a PROMOTION notification to active customers who allow promotional messages. */
export const POST = route({ auth: "required", permission: "discounts.write", rateLimit: { name: "admin-broadcast", limit: 10, windowSec: 3600, by: "user" } }, async (ctx) =>
  sendAnnouncement(ctx.actor, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

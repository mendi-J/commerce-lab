import { route, json } from "@/lib/api";
import { logout } from "@/server/auth";
import { clearSessionCookie } from "@/server/http";

export const POST = route({ auth: "optional" }, async (ctx) => {
  if (ctx.user) await logout(ctx.user.sessionId, { id: ctx.user.id, role: ctx.user.role }, { ip: ctx.ip, userAgent: ctx.userAgent });
  return clearSessionCookie(json({ loggedOut: true }));
});

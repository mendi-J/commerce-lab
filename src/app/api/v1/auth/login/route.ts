import { route, json } from "@/lib/api";
import { login } from "@/server/auth";
import { mergeGuestCart, CART_COOKIE } from "@/server/cart";
import { setSessionCookie, wantsToken } from "@/server/http";
import { prisma } from "@/lib/db";

export const POST = route({ rateLimit: { name: "login", limit: 20, windowSec: 300 } }, async (ctx) => {
  const body = (await ctx.body()) as Record<string, unknown>;
  const { user, token, session } = await login(body, { ip: ctx.ip, userAgent: ctx.userAgent }, { staffOnly: body.portal === "admin" });
  if (user.role.name === "CUSTOMER") await mergeGuestCart(ctx.req.cookies.get(CART_COOKIE)?.value, user.id);
  const profile = await prisma.userProfile.findUnique({ where: { userId: user.id }, select: { onboardingCompletedAt: true } });
  const next = user.role.name !== "CUSTOMER" ? "/admin" : !profile?.onboardingCompletedAt ? "/onboarding" : "/";
  const res = json({
    user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: user.role.name },
    next,
    ...(wantsToken(ctx) ? { token, expiresAt: session.expiresAt } : {}),
  });
  res.cookies.set(CART_COOKIE, "", { path: "/", maxAge: 0 });
  return setSessionCookie(res, token, session.expiresAt, session.rememberMe);
});

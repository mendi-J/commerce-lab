import { route, json } from "@/lib/api";
import { register } from "@/server/auth";
import { mergeGuestCart, CART_COOKIE } from "@/server/cart";
import { setSessionCookie, wantsToken } from "@/server/http";

export const POST = route({ rateLimit: { name: "register", limit: 10, windowSec: 600 } }, async (ctx) => {
  const { user, token, session, verification } = await register(await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent });
  await mergeGuestCart(ctx.req.cookies.get(CART_COOKIE)?.value, user.id);
  const res = json(
    {
      user: { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName, role: "CUSTOMER" },
      verification,
      next: "/onboarding",
      ...(wantsToken(ctx) ? { token, expiresAt: session.expiresAt } : {}),
    },
    { status: 201 },
  );
  res.cookies.set(CART_COOKIE, "", { path: "/", maxAge: 0 });
  return setSessionCookie(res, token, session.expiresAt, false);
});

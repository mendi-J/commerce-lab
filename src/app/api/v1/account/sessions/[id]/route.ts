import { route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";

/** Sign out one of your other devices. */
export const DELETE = route<{ id: string }>({ auth: "required" }, async (ctx) => {
  const res = await prisma.session.updateMany({ where: { id: ctx.params.id, userId: ctx.user.id, revokedAt: null }, data: { revokedAt: new Date() } });
  if (res.count === 0) throw notFound("Session");
  return { revoked: true };
});

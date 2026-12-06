import { route } from "@/lib/api";
import { prisma } from "@/lib/db";
import { notFound } from "@/lib/errors";
import { audit } from "@/lib/audit";
import { publicPayment, reconcilePayment } from "@/server/payments";

export const POST = route<{ ref: string }>({ auth: "required", permission: "payments.write" }, async (ctx) => {
  const p = await prisma.payment.findUnique({ where: { reference: ctx.params.ref } });
  if (!p) throw notFound("Payment");
  const after = await reconcilePayment(p, ctx.actor);
  await audit({ actor: ctx.actor, action: "admin.payment_reconciled", entityType: "Payment", entityId: p.id, metadata: { reference: p.reference, from: p.status, to: after.status }, ip: ctx.ip, userAgent: ctx.userAgent });
  return { payment: publicPayment(after), changed: after.status !== p.status };
});

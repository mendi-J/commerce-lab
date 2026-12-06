import { route } from "@/lib/api";
import { getPayment } from "@/server/payments";
import { auditTrail } from "@/server/admin/queues";

export const GET = route<{ ref: string }>({ auth: "required", permission: "payments.read" }, async (ctx) => {
  const payment = await getPayment(ctx.params.ref, {});
  return { ...payment, audit: await auditTrail("Payment", payment.id) };
});

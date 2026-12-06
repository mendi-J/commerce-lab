import { route, json } from "@/lib/api";
import { initiatePayment, listPayments, publicPayment } from "@/server/payments";

export const GET = route({ auth: "required" }, async (ctx) => listPayments(ctx.query, { userId: ctx.user.id }));
export const POST = route({ auth: "required", sim: "checkout", rateLimit: { name: "payment-init", limit: 30, windowSec: 300, by: "user" } }, async (ctx) => {
  const { payment, duplicate } = await initiatePayment(ctx.user.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent });
  return json({ payment: publicPayment(payment), duplicate }, { status: duplicate ? 200 : 201 });
});

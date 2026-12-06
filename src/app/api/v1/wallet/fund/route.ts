import { route, json } from "@/lib/api";
import { initiatePayment, publicPayment } from "@/server/payments";

export const POST = route({ auth: "required", rateLimit: { name: "wallet-fund", limit: 20, windowSec: 600, by: "user" } }, async (ctx) => {
  const body = (await ctx.body()) as Record<string, unknown>;
  const { payment, duplicate } = await initiatePayment(ctx.user.id, { ...body, purpose: "WALLET_FUNDING", orderId: undefined }, { ip: ctx.ip, userAgent: ctx.userAgent });
  return json({ payment: publicPayment(payment), duplicate }, { status: duplicate ? 200 : 201 });
});

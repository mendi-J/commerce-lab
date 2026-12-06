import { route } from "@/lib/api";
import { publicPayment, submitCard } from "@/server/payments";

export const POST = route<{ ref: string }>({ auth: "required", sim: "checkout", rateLimit: { name: "card", limit: 20, windowSec: 300, by: "user" } }, async (ctx) => {
  const { payment, duplicate } = await submitCard(ctx.user.id, ctx.params.ref, await ctx.body());
  return { payment: publicPayment(payment), duplicate };
});

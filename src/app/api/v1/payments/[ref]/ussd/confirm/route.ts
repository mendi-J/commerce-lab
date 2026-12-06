import { route } from "@/lib/api";
import { confirmUssd, publicPayment } from "@/server/payments";

export const POST = route<{ ref: string }>({ auth: "required", rateLimit: { name: "ussd", limit: 20, windowSec: 300, by: "user" } }, async (ctx) => {
  const { payment, duplicate } = await confirmUssd(ctx.user.id, ctx.params.ref, await ctx.body());
  return { payment: publicPayment(payment), duplicate };
});

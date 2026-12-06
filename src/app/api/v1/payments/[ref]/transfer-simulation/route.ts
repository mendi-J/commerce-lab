import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { TRANSFER_OUTCOMES } from "@/lib/payment-sim";
import { publicPayment, simulateTransfer } from "@/server/payments";

const schema = z.object({ outcome: z.enum(TRANSFER_OUTCOMES.map((o) => o.key) as [string, ...string[]]) });

/** Sandbox control standing in for the bank's webhook. The server decides and records the outcome. */
export const POST = route<{ ref: string }>({ auth: "required", rateLimit: { name: "transfer-sim", limit: 30, windowSec: 300, by: "user" } }, async (ctx) => {
  const { outcome } = parse(schema, await ctx.body());
  const payment = await simulateTransfer(ctx.user.id, ctx.params.ref, outcome as never);
  return { payment: publicPayment(payment) };
});

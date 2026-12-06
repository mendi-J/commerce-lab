import { z } from "zod";
import { route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { parse } from "@/lib/validation";
import { publicPayment, simulateTransfer } from "@/server/payments";

const schema = z.object({ outcome: z.enum(["success", "failed"]) });

/** Manual bank-transfer resolution by finance staff: confirm receipt or mark the transfer failed. */
export const POST = route<{ ref: string }>({ auth: "required", permission: "payments.write" }, async (ctx) => {
  const { outcome } = parse(schema, await ctx.body());
  const p = await simulateTransfer(null, ctx.params.ref, outcome, ctx.actor);
  await audit({ actor: ctx.actor, action: outcome === "success" ? "admin.transfer_confirmed" : "admin.transfer_failed", entityType: "Payment", entityId: p.id, metadata: { reference: p.reference, status: p.status }, ip: ctx.ip, userAgent: ctx.userAgent });
  return publicPayment(p);
});

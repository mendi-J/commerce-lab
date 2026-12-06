import { route } from "@/lib/api";
import { audit } from "@/lib/audit";
import { reconcileAll } from "@/server/payments";

/** Resolves delayed confirmations, processing timeouts and expired sessions, then expires stale unpaid orders. */
export const POST = route({ auth: "required", permission: "payments.write" }, async (ctx) => {
  const result = await reconcileAll(ctx.actor);
  await audit({ actor: ctx.actor, action: "admin.payments_reconciled", entityType: "Payment", metadata: { checked: result.checked, changed: result.changed.length, ordersExpired: result.ordersExpired }, ip: ctx.ip, userAgent: ctx.userAgent });
  return result;
});

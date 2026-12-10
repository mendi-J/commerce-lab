import "server-only";
import { z } from "zod";
import { audit } from "@/lib/audit";
import { parse } from "@/lib/validation";
import { getSetting, setSetting, type CommerceSettings, type DeliverySettings } from "@/lib/settings";

type Actor = { id: string; role: string };
type Meta = { ip?: string | null; userAgent?: string | null };

const option = z
  .object({
    label: z.string().trim().min(2, "Label is required").max(40),
    fee: z.coerce.number().int("Use whole Naira").min(0, "Fee can't be negative").max(1_000_000),
    minDays: z.coerce.number().int().min(0).max(60),
    maxDays: z.coerce.number().int().min(0).max(60),
    enabled: z.boolean(),
  })
  .refine((o) => o.maxDays >= o.minDays, { path: ["maxDays"], message: "Max days must be at least the min days" });

export const settingsSchema = z
  .object({
    delivery: z.object({
      STANDARD: option,
      EXPRESS: option,
      PICKUP: option.and(z.object({ pickupLocation: z.string().trim().min(5, "Pickup address is required").max(200) })),
      freeDeliveryThreshold: z.coerce.number().int().min(0).max(100_000_000),
    }),
    commerce: z.object({
      vatRate: z.coerce.number().min(0, "VAT can't be negative").max(50, "VAT can't exceed 50%"),
      paymentWindowMinutes: z.coerce.number().int().min(5, "At least 5 minutes").max(1440, "At most 24 hours"),
      refundWindowDays: z.coerce.number().int().min(1).max(365),
      maxQuantityPerItem: z.coerce.number().int().min(1).max(100),
    }),
  })
  .refine((s) => s.delivery.STANDARD.enabled || s.delivery.EXPRESS.enabled || s.delivery.PICKUP.enabled, {
    path: ["delivery", "STANDARD", "enabled"],
    message: "At least one delivery option must stay enabled",
  });

export async function getAdminSettings() {
  const [delivery, commerce] = await Promise.all([getSetting("delivery"), getSetting("commerce")]);
  return { delivery, commerce };
}

function diff(before: Record<string, unknown>, after: Record<string, unknown>, prefix = ""): Record<string, { from: unknown; to: unknown }> {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    const a = before[k];
    const b = after[k];
    if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a)) Object.assign(out, diff(a as Record<string, unknown>, b as Record<string, unknown>, `${prefix}${k}.`));
    else if (JSON.stringify(a) !== JSON.stringify(b)) out[`${prefix}${k}`] = { from: a, to: b };
  }
  return out;
}

export async function updateAdminSettings(actor: Actor, input: unknown, meta: Meta) {
  const d = parse(settingsSchema, input);
  const current = await getAdminSettings();
  const delivery: DeliverySettings = { ...current.delivery, ...d.delivery };
  // cancellableStatuses isn't editable here; keep the stored value.
  const commerce: CommerceSettings = { ...current.commerce, ...d.commerce };
  const changes = diff({ delivery: current.delivery, commerce: current.commerce }, { delivery, commerce });
  if (Object.keys(changes).length === 0) return { ...current, changed: [] as string[] };
  await setSetting("delivery", delivery);
  await setSetting("commerce", commerce);
  await audit({ actor, action: "admin.settings_updated", entityType: "Setting", entityId: "store", metadata: { changes }, ...meta });
  return { delivery, commerce, changed: Object.keys(changes) };
}

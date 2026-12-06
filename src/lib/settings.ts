import "server-only";
import { prisma } from "./db";

export type DeliveryOption = { label: string; fee: number; minDays: number; maxDays: number; enabled: boolean };
export type DeliverySettings = {
  STANDARD: DeliveryOption;
  EXPRESS: DeliveryOption;
  PICKUP: DeliveryOption & { pickupLocation: string };
  freeDeliveryThreshold: number;
};
export type CommerceSettings = {
  vatRate: number;
  paymentWindowMinutes: number;
  maxQuantityPerItem: number;
  cancellableStatuses: string[];
  refundWindowDays: number;
};
export type SimArea = "homepage" | "search" | "productDetail" | "cart" | "checkout" | "api";
export type SimulationSettings = Partial<Record<SimArea, { delayMs: number; until: string }>>;

export const DEFAULT_SETTINGS = {
  delivery: {
    STANDARD: { label: "Standard delivery", fee: 2500, minDays: 3, maxDays: 5, enabled: true },
    EXPRESS: { label: "Express delivery", fee: 6000, minDays: 1, maxDays: 2, enabled: true },
    PICKUP: {
      label: "Store pickup",
      fee: 0,
      minDays: 1,
      maxDays: 2,
      enabled: true,
      pickupLocation: "CommerceLab Pickup Hub, 12 Admiralty Way, Lekki Phase 1, Lagos",
    },
    freeDeliveryThreshold: 150000,
  } satisfies DeliverySettings,
  commerce: {
    vatRate: 7.5,
    paymentWindowMinutes: 30,
    maxQuantityPerItem: 10,
    cancellableStatuses: ["AWAITING_PAYMENT", "PAYMENT_PENDING", "CONFIRMED", "PROCESSING"],
    refundWindowDays: 14,
  } satisfies CommerceSettings,
  simulation: {} as SimulationSettings,
};

type SettingTypes = { delivery: DeliverySettings; commerce: CommerceSettings; simulation: SimulationSettings };
type SettingKey = keyof SettingTypes;
/** Declared types rather than the defaults' literal types, so e.g. `enabled: false` is accepted. */
type SettingValue<K extends SettingKey> = SettingTypes[K];

const cache = new Map<string, { value: unknown; at: number }>();
const TTL_MS = 3000;

export async function getSetting<K extends SettingKey>(key: K): Promise<SettingValue<K>> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.value as SettingValue<K>;
  const row = await prisma.setting.findUnique({ where: { key } });
  const value = row
    ? ({ ...(DEFAULT_SETTINGS[key] as object), ...(row.value as object) } as SettingValue<K>)
    : DEFAULT_SETTINGS[key];
  cache.set(key, { value, at: Date.now() });
  return value;
}

export async function setSetting<K extends SettingKey>(key: K, value: SettingValue<K>) {
  await prisma.setting.upsert({
    where: { key },
    create: { key, value: value as object },
    update: { value: value as object },
  });
  cache.delete(key);
}

/** Artificial latency configured from the Test Lab performance scenarios. */
export async function simulatedDelay(area: SimArea) {
  const sim = await getSetting("simulation");
  const entry = sim[area];
  if (!entry || new Date(entry.until).getTime() < Date.now()) return 0;
  const ms = Math.min(Math.max(entry.delayMs, 0), 15000);
  if (ms > 0) await new Promise((r) => setTimeout(r, ms));
  return ms;
}

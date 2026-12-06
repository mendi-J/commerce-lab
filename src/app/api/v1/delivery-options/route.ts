import { route } from "@/lib/api";
import { getSetting } from "@/lib/settings";

export const GET = route({}, async () => {
  const d = await getSetting("delivery");
  return {
    options: (["STANDARD", "EXPRESS", "PICKUP"] as const).filter((k) => d[k].enabled).map((k) => ({ method: k, ...d[k] })),
    freeDeliveryThreshold: d.freeDeliveryThreshold,
  };
});

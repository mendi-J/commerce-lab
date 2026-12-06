import { route } from "@/lib/api";
import { badRequest } from "@/lib/errors";
import type { SimArea } from "@/lib/settings";
import { activeSimulations, assertTestLabEnabled, clearSimulations } from "@/server/test-lab";

const AREAS: SimArea[] = ["homepage", "search", "productDetail", "cart", "checkout", "api"];

export const GET = route({ auth: "required", permission: "testlab.run" }, async () => {
  assertTestLabEnabled();
  return { items: await activeSimulations() };
});

/** DELETE /api/v1/test-lab/simulations[?area=cart] — clears one or all performance simulations. */
export const DELETE = route({ auth: "required", permission: "testlab.run" }, async (ctx) => {
  assertTestLabEnabled();
  const area = ctx.query.area as SimArea | undefined;
  if (area && !AREAS.includes(area)) throw badRequest("Unknown simulation area");
  return { items: await clearSimulations(ctx.actor, { ip: ctx.ip, userAgent: ctx.userAgent }, area) };
});

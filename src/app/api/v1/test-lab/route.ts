import { route } from "@/lib/api";
import { activeSimulations, assertTestLabEnabled, CATEGORY_LABELS, lastRuns, SCENARIOS } from "@/server/test-lab";

/** Scenario catalogue, active performance simulations and the latest run of each scenario. */
export const GET = route({ auth: "required", permission: "testlab.run" }, async () => {
  assertTestLabEnabled();
  const [simulations, last] = await Promise.all([activeSimulations(), lastRuns()]);
  return { enabled: true, categories: CATEGORY_LABELS, scenarios: SCENARIOS, simulations, lastRuns: last };
});

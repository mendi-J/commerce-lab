import { route } from "@/lib/api";
import { assertTestLabEnabled } from "@/server/test-lab";

/** Honours the "api" performance simulation (Test Lab → Delayed API response). */
export const GET = route({ auth: "required", permission: "testlab.run", sim: "api" }, async () => {
  assertTestLabEnabled();
  return { ok: true, respondedAt: new Date().toISOString() };
});

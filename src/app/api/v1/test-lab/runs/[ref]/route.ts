import { route } from "@/lib/api";
import { assertTestLabEnabled, getRun } from "@/server/test-lab";

export const GET = route<{ ref: string }>({ auth: "required", permission: "testlab.run" }, async (ctx) => {
  assertTestLabEnabled();
  return getRun(ctx.params.ref);
});

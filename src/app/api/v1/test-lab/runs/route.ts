import { route, json } from "@/lib/api";
import { assertTestLabEnabled, listRuns, recordBrowserRun } from "@/server/test-lab";

/** Run history, newest first. Filters: category, status, scenario, page, pageSize. */
export const GET = route({ auth: "required", permission: "testlab.run" }, async (ctx) => {
  assertTestLabEnabled();
  return listRuns(ctx.query);
});

/** Records a scenario executed in the admin's browser (API and client-side scenarios). */
export const POST = route({ auth: "required", permission: "testlab.run", rateLimit: { name: "testlab-record", limit: 120, windowSec: 60, by: "user" } }, async (ctx) => {
  assertTestLabEnabled();
  return json(await recordBrowserRun(await ctx.body(), ctx.actor, { ip: ctx.ip, userAgent: ctx.userAgent }), { status: 201 });
});

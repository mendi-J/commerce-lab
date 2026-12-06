import { route, json } from "@/lib/api";
import { SESSION_COOKIE, tokenFromRequestParts } from "@/lib/auth/session";
import { assertTestLabEnabled, runServerScenario } from "@/server/test-lab";
import { SERVER_RUNNERS } from "@/server/test-lab-scenarios";

/** POST /api/v1/test-lab/scenarios/:key { params?: { delayMs, minutes } } — runs a server-side scenario and returns the persisted run. */
export const POST = route<{ key: string }>(
  { auth: "required", permission: "testlab.run", rateLimit: { name: "testlab-run", limit: 60, windowSec: 60, by: "user" } },
  async (ctx) => {
    assertTestLabEnabled();
    const token = tokenFromRequestParts(ctx.req.cookies.get(SESSION_COOKIE)?.value, ctx.req.headers.get("authorization"))?.token ?? null;
    const run = await runServerScenario(
      ctx.params.key,
      await ctx.body(),
      ctx.actor,
      { ip: ctx.ip, userAgent: "CommerceLab Test Lab" },
      { origin: ctx.req.nextUrl.origin, requestToken: token },
      SERVER_RUNNERS,
    );
    return json(run, { status: 201 });
  },
);

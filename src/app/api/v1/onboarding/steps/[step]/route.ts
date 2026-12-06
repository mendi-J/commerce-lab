import { route } from "@/lib/api";
import { submitOnboardingStep } from "@/server/account";

export const POST = route<{ step: string }>({ auth: "required", roles: ["CUSTOMER"], rateLimit: { name: "onboarding", limit: 60, windowSec: 600, by: "user" } }, async (ctx) =>
  submitOnboardingStep(ctx.actor, Number(ctx.params.step), await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

import { route } from "@/lib/api";
import { skipOnboardingStep } from "@/server/account";

export const POST = route<{ step: string }>({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) =>
  skipOnboardingStep(ctx.actor, Number(ctx.params.step), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

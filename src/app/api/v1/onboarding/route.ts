import { route } from "@/lib/api";
import { getOnboarding } from "@/server/account";

export const GET = route({ auth: "required", roles: ["CUSTOMER"] }, async (ctx) => getOnboarding(ctx.user.id));

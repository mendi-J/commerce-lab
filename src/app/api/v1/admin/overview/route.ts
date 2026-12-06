import { route } from "@/lib/api";
import { supportOverview } from "@/server/admin/dashboard";

export const GET = route({ auth: "required", permission: "support.read" }, async (ctx) => supportOverview(ctx.user.id));

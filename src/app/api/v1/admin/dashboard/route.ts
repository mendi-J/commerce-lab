import { route } from "@/lib/api";
import { getDashboard } from "@/server/admin/dashboard";
import { resolveRange } from "@/server/admin/date-range";

/** Dashboard metrics and chart series. Query: range=today|yesterday|7d|30d|90d|custom, from, to (YYYY-MM-DD, Africa/Lagos). */
export const GET = route({ auth: "required", permission: "dashboard.view" }, async (ctx) => getDashboard(resolveRange(ctx.query)));

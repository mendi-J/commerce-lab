import { route } from "@/lib/api";
import { listAppLogs } from "@/server/admin/logs";

export const GET = route({ auth: "required", permission: "audit.read" }, async (ctx) => listAppLogs(ctx.query));

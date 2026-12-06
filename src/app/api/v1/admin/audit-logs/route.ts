import { route } from "@/lib/api";
import { listAuditLogs } from "@/server/admin/logs";

export const GET = route({ auth: "required", permission: "audit.read" }, async (ctx) => listAuditLogs(ctx.query));

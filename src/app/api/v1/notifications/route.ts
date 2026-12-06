import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { listNotifications } from "@/server/notifications";

const q = z.object({ page: z.coerce.number().int().min(1).default(1), pageSize: z.coerce.number().int().min(1).max(50).default(20), unread: z.enum(["true", "false"]).optional() });

export const GET = route({ auth: "required" }, async (ctx) => {
  const f = parse(q, ctx.query);
  return listNotifications(ctx.user.id, { page: f.page, pageSize: f.pageSize, unreadOnly: f.unread === "true" });
});

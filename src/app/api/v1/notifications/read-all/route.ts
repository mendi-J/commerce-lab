import { route } from "@/lib/api";
import { markAllRead } from "@/server/notifications";

export const POST = route({ auth: "required" }, async (ctx) => markAllRead(ctx.user.id));

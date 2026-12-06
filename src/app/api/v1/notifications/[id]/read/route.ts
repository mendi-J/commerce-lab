import { route } from "@/lib/api";
import { markRead } from "@/server/notifications";

export const POST = route<{ id: string }>({ auth: "required" }, async (ctx) => {
  await markRead(ctx.user.id, ctx.params.id);
  return { read: true };
});

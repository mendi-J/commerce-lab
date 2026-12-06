import { route } from "@/lib/api";
import { getRefund } from "@/server/refunds";

export const GET = route<{ id: string }>({ auth: "required" }, async (ctx) => getRefund(ctx.params.id, { userId: ctx.user.id }));

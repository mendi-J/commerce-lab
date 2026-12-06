import { route } from "@/lib/api";
import { getRefund } from "@/server/refunds";

export const GET = route<{ id: string }>({ auth: "required", permission: "refunds.read" }, async (ctx) => getRefund(ctx.params.id, {}));

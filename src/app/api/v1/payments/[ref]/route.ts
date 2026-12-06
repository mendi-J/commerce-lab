import { route } from "@/lib/api";
import { getPayment } from "@/server/payments";

export const GET = route<{ ref: string }>({ auth: "required" }, async (ctx) => getPayment(ctx.params.ref, { userId: ctx.user.id }));

import { route } from "@/lib/api";
import { cancelPayment, publicPayment } from "@/server/payments";

export const POST = route<{ ref: string }>({ auth: "required" }, async (ctx) => ({ payment: publicPayment(await cancelPayment(ctx.user.id, ctx.params.ref)) }));

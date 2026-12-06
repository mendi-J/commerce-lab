import { route } from "@/lib/api";
import { listPayments } from "@/server/payments";

export const GET = route({ auth: "required", permission: "payments.read" }, async (ctx) => listPayments(ctx.query, {}));

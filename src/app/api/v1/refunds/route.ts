import { route } from "@/lib/api";
import { listRefunds } from "@/server/refunds";

export const GET = route({ auth: "required" }, async (ctx) => listRefunds(ctx.query, { userId: ctx.user.id }));

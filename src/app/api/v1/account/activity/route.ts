import { route } from "@/lib/api";
import { paginationSchema, parse } from "@/lib/validation";
import { listActivity } from "@/server/account";

export const GET = route({ auth: "required" }, async (ctx) => listActivity(ctx.user.id, parse(paginationSchema, ctx.query)));

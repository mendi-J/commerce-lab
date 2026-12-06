import { route } from "@/lib/api";

export const GET = route({ auth: "optional" }, async (ctx) => ({ user: ctx.user }));

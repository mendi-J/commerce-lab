import { route } from "@/lib/api";
import { updateReview } from "@/server/reviews";

export const PUT = route<{ id: string }>({ auth: "required" }, async (ctx) => updateReview(ctx.actor, ctx.params.id, await ctx.body()));

import { route } from "@/lib/api";
import { moderateReview } from "@/server/reviews";

/** Body: { status: "PUBLISHED" | "HIDDEN" | "REJECTED", note? } */
export const PATCH = route<{ id: string }>({ auth: "required", permission: "reviews.moderate" }, async (ctx) => moderateReview(ctx.actor, ctx.params.id, await ctx.body()));

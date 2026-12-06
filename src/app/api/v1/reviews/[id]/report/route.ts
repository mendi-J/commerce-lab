import { route } from "@/lib/api";
import { reportReview } from "@/server/reviews";

export const POST = route<{ id: string }>({ auth: "required", rateLimit: { name: "review-report", limit: 20, windowSec: 3600, by: "user" } }, async (ctx) =>
  reportReview(ctx.actor, ctx.params.id, await ctx.body()),
);

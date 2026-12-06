import { route } from "@/lib/api";
import { reviewRefund } from "@/server/refunds";

/** Body: { decision: "UNDER_REVIEW" | "APPROVE" | "REJECT", note? }. Approval executes the refund immediately; rejection needs a note. */
export const POST = route<{ id: string }>({ auth: "required", permission: "refunds.write" }, async (ctx) =>
  reviewRefund(ctx.actor, ctx.params.id, await ctx.body(), { ip: ctx.ip, userAgent: ctx.userAgent }),
);

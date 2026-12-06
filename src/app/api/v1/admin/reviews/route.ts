import { z } from "zod";
import { route } from "@/lib/api";
import { parse, paginationSchema } from "@/lib/validation";
import { moderationQueue } from "@/server/reviews";
import { reviewQueueCounts } from "@/server/admin/queues";

const filter = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["PUBLISHED", "PENDING", "HIDDEN", "REJECTED"]).optional(),
  reported: z.enum(["true"]).optional(),
});

export const GET = route({ auth: "required", permission: "reviews.moderate" }, async (ctx) => {
  const f = parse(filter, ctx.query);
  const [list, counts] = await Promise.all([moderationQueue({ ...f, reported: f.reported === "true" }), reviewQueueCounts()]);
  return { ...list, counts };
});

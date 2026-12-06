import { route } from "@/lib/api";
import { listRefunds } from "@/server/refunds";
import { refundCounts } from "@/server/admin/queues";

export const GET = route({ auth: "required", permission: "refunds.read" }, async (ctx) => {
  const [list, counts] = await Promise.all([listRefunds(ctx.query, {}), refundCounts()]);
  return { ...list, counts };
});

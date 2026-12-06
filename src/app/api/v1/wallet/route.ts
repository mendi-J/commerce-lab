import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { getWallet } from "@/server/payments";

const q = z.object({
  category: z.enum(["FUNDING", "PAYMENT", "REFUND", "REVERSAL", "ADJUSTMENT"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export const GET = route({ auth: "required" }, async (ctx) => getWallet(ctx.user.id, parse(q, ctx.query)));

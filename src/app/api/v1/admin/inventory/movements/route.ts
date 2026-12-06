import { z } from "zod";
import { route } from "@/lib/api";
import { parse, paginationSchema } from "@/lib/validation";
import { listMovements } from "@/server/inventory";

const filter = paginationSchema.extend({
  productId: z.string().max(64).optional(),
  type: z.enum(["STOCK_IN", "STOCK_OUT", "ADJUSTMENT", "RESERVATION", "RELEASE", "SALE", "RETURN"]).optional(),
});

export const GET = route({ auth: "required", permission: "inventory.write" }, async (ctx) => listMovements(parse(filter, ctx.query)));

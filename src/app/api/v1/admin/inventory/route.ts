import { z } from "zod";
import { route } from "@/lib/api";
import { parse, paginationSchema } from "@/lib/validation";
import { listInventory } from "@/server/inventory";

const filter = paginationSchema.extend({
  q: z.string().trim().max(100).optional(),
  stock: z.enum(["low", "out", "in"]).optional(),
  categoryId: z.string().max(64).optional(),
});

export const GET = route({ auth: "required", permission: "inventory.write" }, async (ctx) => listInventory(parse(filter, ctx.query)));

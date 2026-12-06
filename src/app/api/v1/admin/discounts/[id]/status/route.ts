import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { setDiscountActive } from "@/server/pricing";

const schema = z.object({ isActive: z.boolean() });

export const POST = route<{ id: string }>({ auth: "required", permission: "discounts.write" }, async (ctx) =>
  setDiscountActive(ctx.actor, ctx.params.id, parse(schema, await ctx.body()).isActive),
);

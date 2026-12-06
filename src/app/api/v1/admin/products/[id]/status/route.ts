import { z } from "zod";
import { route } from "@/lib/api";
import { parse } from "@/lib/validation";
import { setProductStatus } from "@/server/catalog";

const schema = z.object({ status: z.enum(["ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"]) });

export const POST = route<{ id: string }>({ auth: "required", permission: "catalog.write" }, async (ctx) =>
  setProductStatus(ctx.actor, ctx.params.id, parse(schema, await ctx.body()).status),
);

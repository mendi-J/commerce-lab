import { route, json } from "@/lib/api";
import { createCategory } from "@/server/catalog";
import { adminListCategories } from "@/server/admin/catalog";

export const GET = route({ auth: "required", permission: "catalog.write" }, async () => adminListCategories());
export const POST = route({ auth: "required", permission: "catalog.write" }, async (ctx) => json(await createCategory(ctx.actor, await ctx.body()), { status: 201 }));

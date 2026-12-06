import { route } from "@/lib/api";
import { deleteCategory, updateCategory } from "@/server/catalog";

export const PUT = route<{ id: string }>({ auth: "required", permission: "catalog.write" }, async (ctx) => updateCategory(ctx.actor, ctx.params.id, await ctx.body()));
/** Fails with 422 CATEGORY_NOT_EMPTY while products still belong to the category. */
export const DELETE = route<{ id: string }>({ auth: "required", permission: "catalog.write" }, async (ctx) => deleteCategory(ctx.actor, ctx.params.id));

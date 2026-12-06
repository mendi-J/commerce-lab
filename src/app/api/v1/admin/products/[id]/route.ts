import { route } from "@/lib/api";
import { adminGetProduct, deleteProduct, updateProduct } from "@/server/catalog";

export const GET = route<{ id: string }>({ auth: "required", permission: "catalog.write" }, async (ctx) => adminGetProduct(ctx.params.id));
export const PUT = route<{ id: string }>({ auth: "required", permission: "catalog.write" }, async (ctx) => updateProduct(ctx.actor, ctx.params.id, await ctx.body()));
/** Products with order history are archived instead of deleted; the response says which happened. */
export const DELETE = route<{ id: string }>({ auth: "required", permission: "catalog.write" }, async (ctx) => deleteProduct(ctx.actor, ctx.params.id));

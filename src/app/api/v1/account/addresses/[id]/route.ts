import { route } from "@/lib/api";
import { deleteAddress, updateAddress } from "@/server/account";

export const PUT = route<{ id: string }>({ auth: "required" }, async (ctx) => updateAddress(ctx.actor, ctx.params.id, await ctx.body()));
export const DELETE = route<{ id: string }>({ auth: "required" }, async (ctx) => deleteAddress(ctx.actor, ctx.params.id));

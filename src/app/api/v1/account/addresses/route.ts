import { route, json } from "@/lib/api";
import { createAddress, listAddresses } from "@/server/account";

export const GET = route({ auth: "required" }, async (ctx) => ({ items: await listAddresses(ctx.user.id) }));
export const POST = route({ auth: "required" }, async (ctx) => json(await createAddress(ctx.actor, await ctx.body()), { status: 201 }));

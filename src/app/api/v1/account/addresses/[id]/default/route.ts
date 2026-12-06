import { route } from "@/lib/api";
import { setDefaultAddress } from "@/server/account";

export const POST = route<{ id: string }>({ auth: "required" }, async (ctx) => setDefaultAddress(ctx.actor, ctx.params.id));

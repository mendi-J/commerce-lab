import { route } from "@/lib/api";
import { getCustomer } from "@/server/admin/customers";

export const GET = route<{ id: string }>({ auth: "required", permission: "customers.read" }, async (ctx) => getCustomer(ctx.params.id));

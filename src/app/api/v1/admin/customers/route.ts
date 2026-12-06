import { route } from "@/lib/api";
import { listCustomers } from "@/server/admin/customers";

export const GET = route({ auth: "required", permission: "customers.read" }, async (ctx) => listCustomers(ctx.query));

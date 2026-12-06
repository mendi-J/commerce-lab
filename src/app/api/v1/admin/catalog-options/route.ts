import { route } from "@/lib/api";
import { catalogOptions } from "@/server/admin/catalog";

export const GET = route({ auth: "required", roles: ["ADMIN"] }, async () => catalogOptions());

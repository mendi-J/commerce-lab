import { route } from "@/lib/api";
import { listAgents } from "@/server/support";

export const GET = route({ auth: "required", permission: "support.read" }, async () => ({ items: await listAgents() }));

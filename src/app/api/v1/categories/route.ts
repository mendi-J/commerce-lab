import { route } from "@/lib/api";
import { listCategories } from "@/server/catalog";

export const GET = route({}, async () => ({ items: await listCategories() }));

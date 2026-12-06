import { route } from "@/lib/api";
import { homepageData } from "@/server/catalog";

export const GET = route({ sim: "homepage" }, async () => homepageData());

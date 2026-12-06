import { route } from "@/lib/api";
import { REPORT_KEYS, REPORT_META } from "@/server/reports";

/** Catalogue of available reports. */
export const GET = route({ auth: "required", permission: "reports.read" }, async () => REPORT_KEYS.map((key) => ({ key, ...REPORT_META[key] })));

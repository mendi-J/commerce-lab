import "server-only";
/**
 * Date-range presets for admin dashboards, evaluated in the business timezone (Africa/Lagos, UTC+1,
 * no daylight saving). Ranges are half-open: [from, to).
 */
export const BUSINESS_TZ = "Africa/Lagos";
const LAGOS_OFFSET_MS = 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const RANGE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "Last 7 days" },
  { key: "30d", label: "Last 30 days" },
  { key: "90d", label: "Last 90 days" },
  { key: "custom", label: "Custom range" },
] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number]["key"];

export type DateRange = {
  preset: RangePreset;
  label: string;
  from: Date;
  to: Date;
  /** Lagos calendar dates (YYYY-MM-DD), `toDay` inclusive. */
  fromDay: string;
  toDay: string;
  days: number;
  granularity: "hour" | "day";
};

/** YYYY-MM-DD of the Lagos calendar day containing `d`. */
export const lagosDay = (d: Date) => new Date(d.getTime() + LAGOS_OFFSET_MS).toISOString().slice(0, 10);

/** UTC instant of Lagos midnight at the start of `day` (YYYY-MM-DD). */
export const lagosMidnight = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - LAGOS_OFFSET_MS);

const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const isDay = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

export function resolveRange(params: { range?: string; from?: string; to?: string }, now = new Date()): DateRange {
  const today = lagosDay(now);
  let preset = (RANGE_PRESETS.some((p) => p.key === params.range) ? params.range : "30d") as RangePreset;
  let fromDay: string;
  let toDay: string;
  switch (preset) {
    case "today":
      fromDay = toDay = today;
      break;
    case "yesterday":
      fromDay = toDay = addDays(today, -1);
      break;
    case "7d":
      fromDay = addDays(today, -6);
      toDay = today;
      break;
    case "90d":
      fromDay = addDays(today, -89);
      toDay = today;
      break;
    case "custom":
      if (isDay(params.from) && isDay(params.to)) {
        [fromDay, toDay] = params.from <= params.to ? [params.from, params.to] : [params.to, params.from];
        // Cap custom ranges at two years to keep charts and queries bounded.
        if (Date.parse(toDay) - Date.parse(fromDay) > 730 * DAY_MS) fromDay = addDays(toDay, -730);
        break;
      }
      preset = "30d";
      fromDay = addDays(today, -29);
      toDay = today;
      break;
    default:
      fromDay = addDays(today, -29);
      toDay = today;
  }
  const days = Math.round((Date.parse(toDay) - Date.parse(fromDay)) / DAY_MS) + 1;
  const label = preset === "custom" ? `${fromDay} → ${toDay}` : RANGE_PRESETS.find((p) => p.key === preset)!.label;
  return { preset, label, from: lagosMidnight(fromDay), to: lagosMidnight(addDays(toDay, 1)), fromDay, toDay, days, granularity: days <= 2 ? "hour" : "day" };
}

/** The equal-length period immediately before `r`, for period-over-period deltas. */
export function previousRange(r: DateRange): { from: Date; to: Date } {
  const len = r.to.getTime() - r.from.getTime();
  return { from: new Date(r.from.getTime() - len), to: r.from };
}

/** Bucket keys covering the range, matching the SQL `to_char` formats used by the dashboard. */
export function bucketKeys(r: DateRange): string[] {
  const keys: string[] = [];
  if (r.granularity === "hour") {
    for (let d = r.fromDay; d <= r.toDay; d = addDays(d, 1)) for (let h = 0; h < 24; h++) keys.push(`${d} ${String(h).padStart(2, "0")}`);
  } else {
    for (let d = r.fromDay; d <= r.toDay; d = addDays(d, 1)) keys.push(d);
  }
  return keys;
}

/** Last `n` Lagos calendar months as YYYY-MM, oldest first. */
export function lastMonths(n: number, now = new Date()): string[] {
  const [y, m] = lagosDay(now).split("-").map(Number);
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1 - i, 1));
    out.push(dt.toISOString().slice(0, 7));
  }
  return out;
}

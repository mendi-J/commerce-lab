"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronsUpDown, Download, FileText, Search } from "lucide-react";
import type { Cell, ColumnFormat, Report } from "@/server/reports";
import { Card, CardHeader, EmptyState, Stat, Table, Td, Th } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { buttonClass, Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { cn } from "@/lib/cn";
import { ReportChart } from "./report-chart";

const naira = (n: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n);

export function formatCell(v: Cell, format: ColumnFormat): React.ReactNode {
  if (v === null || v === undefined || v === "") return <span className="text-slate-400">—</span>;
  switch (format) {
    case "naira":
      return naira(Number(v));
    case "number":
      return typeof v === "number" ? v.toLocaleString("en-NG") : v;
    case "percent":
      return `${v}%`;
    case "hours":
      return Number(v) < 1 ? `${Math.round(Number(v) * 60)} min` : Number(v) >= 48 ? `${(Number(v) / 24).toFixed(1)} days` : `${v} h`;
    case "date":
      return typeof v === "string" && /^\d{4}-\d{2}$/.test(v)
        ? new Date(`${v}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric" })
        : new Date(typeof v === "string" && v.length === 10 ? `${v}T12:00:00Z` : String(v)).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", year: "numeric" });
    case "datetime":
      return new Date(String(v)).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });
    case "status":
      return <StatusBadge status={String(v)} />;
    default:
      return String(v);
  }
}

const NUMERIC: ColumnFormat[] = ["naira", "number", "percent", "hours"];

function lagosToday() {
  return new Date(Date.now() + 3600_000).toISOString().slice(0, 10);
}
function shift(day: string, n: number) {
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86400_000).toISOString().slice(0, 10);
}
const PRESETS: { label: string; range: () => [string, string] }[] = [
  { label: "Today", range: () => [lagosToday(), lagosToday()] },
  { label: "7 days", range: () => [shift(lagosToday(), -6), lagosToday()] },
  { label: "30 days", range: () => [shift(lagosToday(), -29), lagosToday()] },
  { label: "90 days", range: () => [shift(lagosToday(), -89), lagosToday()] },
  { label: "This month", range: () => [`${lagosToday().slice(0, 8)}01`, lagosToday()] },
  { label: "12 months", range: () => [shift(lagosToday(), -364), lagosToday()] },
];

export function ReportView({ report }: { report: Report }) {
  const router = useRouter();
  const [from, setFrom] = useState(report.range.from);
  const [to, setTo] = useState(report.range.to);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);
  const [rangeError, setRangeError] = useState<string | null>(null);

  const go = (f: string, t: string) => {
    if (!f || !t) return setRangeError("Choose both dates");
    if (f > t) return setRangeError("Start date must be on or before the end date");
    setRangeError(null);
    setFrom(f);
    setTo(t);
    router.push(`/admin/reports?report=${report.key}&from=${f}&to=${t}`);
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    let out = q ? report.rows.filter((r) => Object.values(r).some((v) => v !== null && String(v).toLowerCase().includes(q))) : report.rows;
    if (sort) {
      const col = report.columns.find((c) => c.key === sort.key);
      const numeric = col && NUMERIC.includes(col.format);
      out = [...out].sort((a, b) => {
        const x = a[sort.key];
        const y = b[sort.key];
        if (x === null || x === undefined) return 1;
        if (y === null || y === undefined) return -1;
        const cmp = numeric ? Number(x) - Number(y) : String(x).localeCompare(String(y));
        return sort.dir === "asc" ? cmp : -cmp;
      });
    }
    return out;
  }, [report, query, sort]);

  const exportHref = (format: "csv" | "pdf") => `/api/v1/admin/reports/${report.key}?format=${format}&from=${report.range.from}&to=${report.range.to}`;
  const toggleSort = (key: string) => setSort((s) => (s?.key !== key ? { key, dir: "desc" } : s.dir === "desc" ? { key, dir: "asc" } : null));
  const activePreset = PRESETS.find((p) => {
    const [f, t] = p.range();
    return f === report.range.from && t === report.range.to;
  })?.label;

  return (
    <div className="space-y-6" data-testid="report-view" data-report={report.key}>
      <Card className="p-4">
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date range presets">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                onClick={() => go(...p.range())}
                aria-pressed={activePreset === p.label}
                className={cn("h-9 rounded-lg border px-3 text-sm", activePreset === p.label ? "border-brand-600 bg-brand-50 font-medium text-brand-800" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50")}
              >
                {p.label}
              </button>
            ))}
          </div>
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              go(from, to);
            }}
          >
            <Input label="From" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="w-40" data-testid="report-from" />
            <Input label="To" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="w-40" data-testid="report-to" />
            <Button type="submit" variant="outline" data-testid="report-apply">
              Apply
            </Button>
          </form>
          <div className="ml-auto flex gap-2">
            <a href={exportHref("csv")} className={buttonClass("outline")} data-testid="report-export-csv" download>
              <Download className="h-4 w-4" aria-hidden /> CSV
            </a>
            <a href={exportHref("pdf")} className={buttonClass("outline")} data-testid="report-export-pdf" download>
              <FileText className="h-4 w-4" aria-hidden /> PDF
            </a>
          </div>
        </div>
        {rangeError && (
          <p role="alert" className="mt-2 text-sm text-red-600">
            {rangeError}
          </p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-3" data-testid="report-summary">
        {report.summary.map((s) => (
          <Stat key={s.label} label={s.label} value={s.value === null ? "—" : s.format === "text" ? <span className="text-lg">{s.value}</span> : formatCell(s.value as Cell, s.format)} hint={s.hint} />
        ))}
      </div>

      {report.chart && (
        <Card>
          <CardHeader title={report.chart.title} description={`${report.range.from} to ${report.range.to}`} />
          <div className="p-4" data-testid="report-chart">
            <ReportChart chart={report.chart} />
          </div>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Data"
          description={
            report.truncated
              ? `Showing the first ${report.rows.length.toLocaleString()} of ${report.totalRows.toLocaleString()} rows. Narrow the date range to see everything.`
              : `${rows.length.toLocaleString()} of ${report.rows.length.toLocaleString()} row${report.rows.length === 1 ? "" : "s"}`
          }
          action={
            <label className="relative block w-64">
              <span className="sr-only">Search this report</span>
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search rows"
                className="h-9 w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
                data-testid="report-search"
              />
            </label>
          }
        />
        {rows.length === 0 ? (
          <EmptyState title={report.rows.length ? "No rows match your search" : "No records in this period"} description={report.rows.length ? "Try a different search term." : "Choose a wider date range."} className="py-12" />
        ) : (
          <Table>
            <thead>
              <tr>
                {report.columns.map((c) => {
                  const active = sort?.key === c.key;
                  const Icon = !active ? ChevronsUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
                  return (
                    <Th key={c.key} className={NUMERIC.includes(c.format) ? "text-right" : undefined}>
                      <button type="button" onClick={() => toggleSort(c.key)} className={cn("inline-flex items-center gap-1 uppercase hover:text-slate-800", active && "text-slate-900")}>
                        {c.label}
                        <span className="sr-only">{active ? (sort.dir === "asc" ? ", sorted ascending" : ", sorted descending") : ", sortable"}</span>
                        <Icon className="h-3 w-3" aria-hidden />
                      </button>
                    </Th>
                  );
                })}
              </tr>
            </thead>
            <tbody data-testid="report-rows">
              {rows.map((r, i) => (
                <tr key={i} className="hover:bg-slate-50">
                  {report.columns.map((c) => (
                    <Td key={c.key} className={cn(NUMERIC.includes(c.format) && "text-right tabular-nums", c.format === "text" && "max-w-[18rem] truncate", (c.format === "date" || c.format === "datetime") && "whitespace-nowrap")}>
                      {formatCell(r[c.key] ?? null, c.format)}
                    </Td>
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {report.notes.length > 0 && (
          <div className="border-t border-slate-100 px-5 py-3 text-xs text-slate-500">
            {report.notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

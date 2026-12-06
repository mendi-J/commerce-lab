"use client";

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from "recharts";
import type { NameType, ValueType } from "recharts/types/component/DefaultTooltipContent";

/** Chart palette (dataviz reference instance, light surface). */
export const VIZ = {
  series1: "#257de0",
  good: "#0aac23",
  critical: "#dc3c3d",
  warning: "#fbb315",
  grid: "#e7e7e7",
  axis: "#c2c2c2",
  ink: "#191919",
  inkMuted: "#666666",
  surface: "#ffffff",
};

const compact = (n: number) => new Intl.NumberFormat("en-NG", { notation: "compact", maximumFractionDigits: 1 }).format(n);
const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const nairaCompact = (n: number) => (Math.abs(n) >= 10_000 ? `₦${compact(n)}` : naira(n));
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-12-06" → "6 Dec"; "2026-12-06 14" → "14:00"; "2026-12" → "Dec 26". */
export function bucketLabel(k: string) {
  if (/^\d{4}-\d{2}-\d{2} \d{2}$/.test(k)) return `${k.slice(11)}:00`;
  if (/^\d{4}-\d{2}-\d{2}$/.test(k)) return `${Number(k.slice(8))} ${MONTHS[Number(k.slice(5, 7)) - 1]}`;
  if (/^\d{4}-\d{2}$/.test(k)) return `${MONTHS[Number(k.slice(5, 7)) - 1]} ${k.slice(0, 4)}`;
  return k;
}

const axisProps = { stroke: VIZ.axis, tick: { fill: VIZ.inkMuted, fontSize: 11 }, tickLine: false } as const;

function TooltipBox({ title, rows }: { title: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-[140px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 font-medium text-slate-900">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center justify-between gap-4 text-slate-600">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="h-2 w-2 rounded-sm" style={{ background: r.color }} aria-hidden />}
            {r.label}
          </span>
          <span className="font-medium tabular-nums text-slate-900">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer select-none text-slate-500 hover:text-slate-700">Show data table</summary>
      <div className="mt-2 max-h-56 overflow-auto rounded-md border border-slate-200">
        <table className="w-full text-left tabular-nums">
          <thead className="sticky top-0 bg-slate-50 text-slate-500">
            <tr>{head.map((h) => <th key={h} scope="col" className="px-2 py-1 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className="border-t border-slate-100">{r.map((c, j) => <td key={j} className="px-2 py-1 text-slate-700">{c}</td>)}</tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const tickInterval = (len: number) => (len > 31 ? Math.ceil(len / 10) - 1 : len > 14 ? 2 : 0);

export function RevenueTrendChart({ data }: { data: { bucket: string; revenue: number; payments: number }[] }) {
  return (
    <div>
      <div className="h-64" role="img" aria-label="Revenue trend line chart">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={VIZ.grid} />
            <XAxis dataKey="bucket" tickFormatter={bucketLabel} interval={tickInterval(data.length)} {...axisProps} />
            <YAxis tickFormatter={nairaCompact} width={60} axisLine={false} {...axisProps} />
            <Tooltip
              cursor={{ stroke: VIZ.axis, strokeWidth: 1 }}
              content={({ active, payload }: TooltipContentProps<ValueType, NameType>) =>
                active && payload?.length ? (
                  <TooltipBox title={bucketLabel(String(payload[0].payload.bucket))} rows={[{ label: "Revenue", value: naira(payload[0].payload.revenue), color: VIZ.series1 }, { label: "Payments", value: String(payload[0].payload.payments) }]} />
                ) : null
              }
            />
            <Area type="monotone" dataKey="revenue" stroke={VIZ.series1} strokeWidth={2} fill={VIZ.series1} fillOpacity={0.1} activeDot={{ r: 4, stroke: VIZ.surface, strokeWidth: 2 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <DataTable head={["Period", "Revenue", "Payments"]} rows={data.map((d) => [bucketLabel(d.bucket), naira(d.revenue), d.payments])} />
    </div>
  );
}

export function TransactionsChart({ data }: { data: { bucket: string; successful: number; failed: number }[] }) {
  return (
    <div>
      <div className="h-64" role="img" aria-label="Successful and failed transactions per period, stacked bar chart">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={VIZ.grid} />
            <XAxis dataKey="bucket" tickFormatter={bucketLabel} interval={tickInterval(data.length)} {...axisProps} />
            <YAxis allowDecimals={false} width={36} axisLine={false} {...axisProps} />
            <Tooltip
              cursor={{ fill: "rgba(11,11,11,0.04)" }}
              content={({ active, payload }: TooltipContentProps<ValueType, NameType>) =>
                active && payload?.length ? (
                  <TooltipBox
                    title={bucketLabel(String(payload[0].payload.bucket))}
                    rows={[
                      { label: "Successful", value: String(payload[0].payload.successful), color: VIZ.good },
                      { label: "Failed", value: String(payload[0].payload.failed), color: VIZ.critical },
                    ]}
                  />
                ) : null
              }
            />
            <Legend iconType="square" iconSize={10} wrapperStyle={{ fontSize: 12, color: VIZ.inkMuted }} />
            <Bar dataKey="successful" name="Successful" stackId="t" fill={VIZ.good} stroke={VIZ.surface} strokeWidth={1} maxBarSize={24} isAnimationActive={false} />
            <Bar dataKey="failed" name="Failed" stackId="t" fill={VIZ.critical} stroke={VIZ.surface} strokeWidth={1} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable head={["Period", "Successful", "Failed"]} rows={data.map((d) => [bucketLabel(d.bucket), d.successful, d.failed])} />
    </div>
  );
}

/** Single-series column chart (monthly revenue, registrations). */
export function ColumnChart({ data, xKey, yKey, label, money = false }: { data: Record<string, string | number>[]; xKey: string; yKey: string; label: string; money?: boolean }) {
  const fmt = (v: number) => (money ? naira(v) : v.toLocaleString("en-NG"));
  return (
    <div>
      <div className="h-56" role="img" aria-label={`${label} column chart`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke={VIZ.grid} />
            <XAxis dataKey={xKey} tickFormatter={(k: string) => (/^\d{4}-\d{2}$/.test(k) ? bucketLabel(k).slice(0, 3) : bucketLabel(k))} interval={tickInterval(data.length)} {...axisProps} />
            <YAxis allowDecimals={false} tickFormatter={money ? nairaCompact : (v: number) => compact(v)} width={money ? 60 : 36} axisLine={false} {...axisProps} />
            <Tooltip
              cursor={{ fill: "rgba(11,11,11,0.04)" }}
              content={({ active, payload }: TooltipContentProps<ValueType, NameType>) =>
                active && payload?.length ? <TooltipBox title={bucketLabel(String(payload[0].payload[xKey]))} rows={[{ label, value: fmt(Number(payload[0].payload[yKey])), color: VIZ.series1 }]} /> : null
              }
            />
            <Bar dataKey={yKey} name={label} fill={VIZ.series1} radius={[4, 4, 0, 0]} maxBarSize={24} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <DataTable head={["Period", label]} rows={data.map((d) => [bucketLabel(String(d[xKey])), fmt(Number(d[yKey]))])} />
    </div>
  );
}

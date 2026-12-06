"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { ReportChart as Chart } from "@/server/reports";

/**
 * Report charts. Palette: categorical slots 1–2 of the validated reference palette (blue, orange), in fixed
 * order. Thin marks, 4px rounded bar ends, 2px lines, a recessive horizontal grid and a hover tooltip.
 */
const SERIES = ["#257de0", "#f47230"];
const GRID = "#e2e8f0";
const AXIS = "#64748b";

const compactNaira = (n: number) => {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `₦${(n / 1_000_000).toFixed(abs >= 10_000_000 ? 0 : 1)}M`;
  if (abs >= 1_000) return `₦${Math.round(n / 1_000)}k`;
  return `₦${n}`;
};
const fullNaira = (n: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(n);
const fullNumber = (n: number) => n.toLocaleString("en-NG");

const shortDate = (v: string) => {
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  if (/^\d{4}-\d{2}$/.test(v)) return new Date(`${v}-15T12:00:00Z`).toLocaleDateString("en-GB", { month: "short", year: "2-digit" });
  return v;
};

function ChartTooltip({ active, payload, label, chart }: { active?: boolean; payload?: { dataKey: string; value: number; color: string; name: string }[]; label?: string; chart: Chart }) {
  if (!active || !payload?.length) return null;
  const fmt = chart.format === "naira" ? fullNaira : fullNumber;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-md">
      <p className="mb-1 font-medium text-slate-900">{chart.xKey === "period" ? shortDate(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2 text-slate-600">
          <span className="inline-block h-2 w-2 rounded-full" style={{ background: p.color }} aria-hidden />
          <span>{p.name}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums text-slate-900">{fmt(p.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function ReportChart({ chart }: { chart: Chart }) {
  const tick = { fill: AXIS, fontSize: 12 };
  const yFmt = chart.format === "naira" ? compactNaira : (n: number) => fullNumber(n);
  const multi = chart.series.length > 1;
  const empty = chart.data.every((d) => chart.series.every((s) => !Number(d[s.key])));
  if (!chart.data.length || empty) {
    return <div className="flex h-64 items-center justify-center rounded-lg border border-dashed border-slate-200 text-sm text-slate-500">No data to chart for this period</div>;
  }

  if (chart.type === "hbar") {
    const height = Math.max(160, chart.data.length * 34 + 40);
    return (
      <div style={{ height }} role="img" aria-label={`${chart.title} bar chart`}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chart.data} layout="vertical" margin={{ top: 4, right: 24, bottom: 4, left: 8 }} barCategoryGap={6}>
            <CartesianGrid horizontal={false} stroke={GRID} />
            <XAxis type="number" tick={tick} tickFormatter={yFmt} axisLine={false} tickLine={false} allowDecimals={false} />
            <YAxis type="category" dataKey={chart.xKey} tick={tick} width={170} axisLine={false} tickLine={false} tickFormatter={(v: string) => (v.length > 26 ? `${v.slice(0, 25)}…` : v)} />
            <Tooltip cursor={{ fill: "#f1f5f9" }} content={<ChartTooltip chart={chart} />} />
            {chart.series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES[i]} radius={[0, 4, 4, 0]} maxBarSize={22} isAnimationActive={false} />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );
  }

  const common = { data: chart.data, margin: { top: 8, right: 16, bottom: 4, left: 8 } };
  const xAxis = <XAxis dataKey={chart.xKey} tick={tick} tickFormatter={chart.xKey === "period" ? shortDate : undefined} axisLine={{ stroke: GRID }} tickLine={false} minTickGap={24} />;
  const yAxis = <YAxis tick={tick} tickFormatter={yFmt} axisLine={false} tickLine={false} width={chart.format === "naira" ? 64 : 44} allowDecimals={false} />;
  return (
    <div className="h-72" role="img" aria-label={`${chart.title} chart`}>
      <ResponsiveContainer width="100%" height="100%">
        {chart.type === "line" ? (
          <LineChart {...common}>
            <CartesianGrid vertical={false} stroke={GRID} />
            {xAxis}
            {yAxis}
            <Tooltip cursor={{ stroke: "#94a3b8", strokeDasharray: "3 3" }} content={<ChartTooltip chart={chart} />} />
            {multi && <Legend verticalAlign="top" align="right" iconType="plainline" height={28} wrapperStyle={{ fontSize: 12, color: "#334155" }} />}
            {chart.series.map((s, i) => (
              <Line key={s.key} type="monotone" dataKey={s.key} name={s.label} stroke={SERIES[i]} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#fff", strokeWidth: 2 }} isAnimationActive={false} />
            ))}
          </LineChart>
        ) : (
          <BarChart {...common} barCategoryGap="20%">
            <CartesianGrid vertical={false} stroke={GRID} />
            {xAxis}
            {yAxis}
            <Tooltip cursor={{ fill: "#f1f5f9" }} content={<ChartTooltip chart={chart} />} />
            {multi && <Legend verticalAlign="top" align="right" height={28} wrapperStyle={{ fontSize: 12, color: "#334155" }} />}
            {chart.series.map((s, i) => (
              <Bar key={s.key} dataKey={s.key} name={s.label} fill={SERIES[i]} radius={[4, 4, 0, 0]} maxBarSize={40} isAnimationActive={false} />
            ))}
          </BarChart>
        )}
      </ResponsiveContainer>
    </div>
  );
}

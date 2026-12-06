import { CheckCircle2, Clock, XCircle } from "lucide-react";

/**
 * Horizontal bar chart in plain HTML: one hue (magnitude), the row label names each bar and the value
 * sits at the bar end, so identity never depends on colour. Hovering a row shows the full detail.
 */
export function BarList({ rows, valueLabel, empty = "No data for this period.", testId }: { rows: { label: React.ReactNode; value: number; display: string; detail?: string; href?: string }[]; valueLabel: string; empty?: string; testId?: string }) {
  if (!rows.length || rows.every((r) => r.value === 0)) return <p className="py-8 text-center text-sm text-slate-500">{empty}</p>;
  const max = Math.max(...rows.map((r) => r.value), 1);
  return (
    <ul className="space-y-2.5" aria-label={valueLabel} data-testid={testId}>
      {rows.map((r, i) => (
        <li key={i} title={r.detail} className="group grid grid-cols-[minmax(0,42%)_1fr_auto] items-center gap-3 rounded px-1 py-0.5 text-sm hover:bg-slate-50">
          <span className="truncate text-slate-700">{r.href ? <a href={r.href} className="hover:underline">{r.label}</a> : r.label}</span>
          <span className="block h-3" aria-hidden>
            <span className="block h-3 rounded-r-[4px] bg-[#257de0] transition-[filter] group-hover:brightness-110" style={{ width: `${Math.max((r.value / max) * 100, 2)}%` }} />
          </span>
          <span className="tabular-nums text-xs font-medium text-slate-900">{r.display}</span>
        </li>
      ))}
    </ul>
  );
}

/** Successful vs failed vs pending as one 100% bar, using reserved status colours plus icons and labels. */
export function OutcomeBar({ successful, failed, pending }: { successful: number; failed: number; pending: number }) {
  const total = successful + failed + pending;
  if (!total) return <p className="py-8 text-center text-sm text-slate-500">No transactions in this period.</p>;
  const pct = (n: number) => (n / total) * 100;
  const parts = [
    { key: "Successful", n: successful, color: "#0aac23", Icon: CheckCircle2, cls: "text-emerald-700" },
    { key: "Failed", n: failed, color: "#dc3c3d", Icon: XCircle, cls: "text-red-700" },
    { key: "Pending", n: pending, color: "#fbb315", Icon: Clock, cls: "text-amber-700" },
  ].filter((p) => p.n > 0);
  const rate = Math.round((successful / Math.max(successful + failed, 1)) * 1000) / 10;
  return (
    <div>
      <p className="text-3xl font-semibold tracking-tight text-slate-900">{rate}%</p>
      <p className="text-sm text-slate-500">success rate (successful ÷ completed attempts)</p>
      <div className="mt-4 flex h-4 w-full gap-[2px] overflow-hidden rounded" role="img" aria-label={parts.map((p) => `${p.key} ${p.n}`).join(", ")}>
        {parts.map((p) => (
          <span key={p.key} title={`${p.key}: ${p.n} (${pct(p.n).toFixed(1)}%)`} style={{ width: `${pct(p.n)}%`, background: p.color }} />
        ))}
      </div>
      <ul className="mt-3 space-y-1.5 text-sm">
        {parts.map((p) => (
          <li key={p.key} className="flex items-center justify-between">
            <span className="flex items-center gap-2 text-slate-700">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: p.color }} aria-hidden />
              <p.Icon className={`h-4 w-4 ${p.cls}`} aria-hidden /> {p.key}
            </span>
            <span className="tabular-nums font-medium text-slate-900">
              {p.n.toLocaleString("en-NG")} <span className="font-normal text-slate-500">· {pct(p.n).toFixed(1)}%</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

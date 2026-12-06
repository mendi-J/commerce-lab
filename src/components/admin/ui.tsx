import Link from "next/link";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";

/** Pill-style quick filters (e.g. status tabs) that link to filtered URLs. */
export function QuickFilters({ items, active, testId }: { items: { label: string; href: string; value: string; count?: number }[]; active: string; testId?: string }) {
  return (
    <nav aria-label="Quick filters" className="mb-4 flex flex-wrap gap-1.5" data-testid={testId}>
      {items.map((i) => {
        const on = i.value === active;
        return (
          <Link
            key={i.value || "all"}
            href={i.href}
            aria-current={on ? "page" : undefined}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm", on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50")}
          >
            {i.label}
            {i.count !== undefined && <span className={cn("rounded-full px-1.5 text-xs tabular-nums", on ? "bg-white/20" : "bg-slate-100 text-slate-600")}>{i.count}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

/** Builds a URL from a base path and params, skipping empty values. */
export function hrefWith(base: string, params: Record<string, string | number | undefined | null>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== "") sp.set(k, String(v));
  const q = sp.toString();
  return q ? `${base}?${q}` : base;
}

export function DL({ items, className, cols = 2 }: { items: [React.ReactNode, React.ReactNode][]; className?: string; cols?: 1 | 2 | 3 }) {
  return (
    <dl className={cn("grid gap-x-6 gap-y-3 text-sm", cols === 1 ? "grid-cols-1" : cols === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3", className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="min-w-0">
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{k}</dt>
          <dd className="mt-0.5 break-words text-slate-900">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

export type TimelineItem = { id: string; title: React.ReactNode; at: Date | string; body?: React.ReactNode; meta?: React.ReactNode; tone?: "default" | "good" | "bad" | "warn" };

export function Timeline({ items, empty = "Nothing yet." }: { items: TimelineItem[]; empty?: string }) {
  if (!items.length) return <p className="text-sm text-slate-500">{empty}</p>;
  const dot = { default: "bg-slate-400", good: "bg-emerald-500", bad: "bg-red-500", warn: "bg-amber-500" };
  return (
    <ol className="relative space-y-4 border-l border-slate-200 pl-5">
      {items.map((i) => (
        <li key={i.id} className="relative">
          <span aria-hidden className={cn("absolute -left-[25px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-white", dot[i.tone ?? "default"])} />
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <p className="text-sm font-medium text-slate-900">{i.title}</p>
            <time className="text-xs text-slate-500" dateTime={new Date(i.at).toISOString()}>
              {formatDateTime(i.at)}
            </time>
          </div>
          {i.body && <div className="mt-0.5 text-sm text-slate-600">{i.body}</div>}
          {i.meta && <div className="mt-0.5 text-xs text-slate-500">{i.meta}</div>}
        </li>
      ))}
    </ol>
  );
}

export function JsonDetails({ value, summary = "Details" }: { value: unknown; summary?: string }) {
  const empty = value === null || value === undefined || (typeof value === "object" && Object.keys(value as object).length === 0);
  if (empty) return <span className="text-slate-400">—</span>;
  return (
    <details className="group max-w-md">
      <summary className="cursor-pointer select-none text-xs font-medium text-brand-700 hover:underline">{summary}</summary>
      <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-slate-900 p-2 text-[11px] leading-relaxed text-slate-100">{JSON.stringify(value, null, 2)}</pre>
    </details>
  );
}

export function Thumb({ src, alt, size = 40 }: { src: string | null | undefined; alt: string; size?: number }) {
  return src ? (
    // Product images come from arbitrary admin-entered hosts, so a plain <img> avoids next/image domain config.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={size} height={size} loading="lazy" className="shrink-0 rounded-md border border-slate-200 bg-slate-50 object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="shrink-0 rounded-md border border-dashed border-slate-300 bg-slate-50" style={{ width: size, height: size }} aria-hidden />
  );
}

export function MethodLabel({ method }: { method: string }) {
  const m: Record<string, string> = { CARD: "Card", BANK_TRANSFER: "Bank transfer", USSD: "USSD", WALLET: "Wallet" };
  return <>{m[method] ?? method}</>;
}

/** Card brand + last4 only; full card numbers are never stored. */
export function cardSummary(metadata: unknown) {
  const m = (metadata ?? {}) as { card?: { brand?: string; last4?: string }; last4?: string; brand?: string; bankName?: string; accountNumber?: string; ussdCode?: string };
  const card = m.card ?? (m.last4 ? m : null);
  if (card?.last4) return `${card.brand ?? "Card"} •••• ${card.last4}`;
  if (m.accountNumber) return `${m.bankName ?? "Bank"} · ${m.accountNumber}`;
  if (m.bankName) return m.bankName;
  return null;
}

export function TableCard({ children, footer, className }: { children: React.ReactNode; footer?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm", className)}>
      {children}
      {footer && <div className="border-t border-slate-100 px-4 pb-3">{footer}</div>}
    </div>
  );
}

export function EmptyRow({ colSpan, children = "No results match these filters." }: { colSpan: number; children?: React.ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-slate-500">
        {children}
      </td>
    </tr>
  );
}

export const sp = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

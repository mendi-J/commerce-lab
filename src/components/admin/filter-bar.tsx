"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Loader2, Search, X } from "lucide-react";
import { cn } from "@/lib/cn";

/**
 * URL-driven filter form. Selects and dates apply immediately; text fields apply on Enter or "Apply".
 * Empty values are dropped and pagination resets on every change.
 */
export function FilterBar({ action, children, className, keep = [] }: { action: string; children: React.ReactNode; className?: string; keep?: [string, string][] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const go = (form: HTMLFormElement) => {
    const sp = new URLSearchParams();
    for (const [k, v] of keep) sp.set(k, v);
    new FormData(form).forEach((v, k) => {
      if (typeof v === "string" && v.trim() !== "") sp.set(k, v.trim());
    });
    const q = sp.toString();
    start(() => router.push(q ? `${action}?${q}` : action));
  };
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        go(e.currentTarget);
      }}
      onChange={(e) => {
        const t = e.target as HTMLElement;
        if (t.tagName === "SELECT" || (t as HTMLInputElement).type === "date" || (t as HTMLInputElement).type === "checkbox") go(e.currentTarget);
      }}
      className={cn("flex flex-wrap items-end gap-2", className)}
    >
      {children}
      <button type="submit" className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-slate-900 px-3 text-sm font-medium text-white hover:bg-slate-800" data-testid="filter-apply">
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />} Apply
      </button>
      <button
        type="button"
        onClick={() => start(() => router.push(keep.length ? `${action}?${new URLSearchParams(keep)}` : action))}
        className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-sm text-slate-600 hover:bg-slate-100"
      >
        <X className="h-4 w-4" /> Reset
      </button>
    </form>
  );
}

const ctl = "h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-sm text-slate-900 shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30";

export function FilterSearch({ name = "q", defaultValue, placeholder, label = "Search", className }: { name?: string; defaultValue?: string; placeholder?: string; label?: string; className?: string }) {
  return (
    <label className={cn("flex min-w-[220px] flex-1 flex-col gap-1 text-xs font-medium text-slate-500", className)}>
      {label}
      <input type="search" name={name} defaultValue={defaultValue} placeholder={placeholder} className={ctl} />
    </label>
  );
}

export function FilterSelect({ name, label, defaultValue, options, all = "All", testId }: { name: string; label: string; defaultValue?: string; options: { value: string; label: string }[]; all?: string | null; testId?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">
      {label}
      <select name={name} defaultValue={defaultValue ?? ""} className={cn(ctl, "pr-8")} data-testid={testId}>
        {all !== null && <option value="">{all}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function FilterDate({ name, label, defaultValue }: { name: string; label: string; defaultValue?: string }) {
  return (
    <label className="flex flex-col gap-1 text-xs font-medium text-slate-500">
      {label}
      <input type="date" name={name} defaultValue={defaultValue} className={ctl} />
    </label>
  );
}

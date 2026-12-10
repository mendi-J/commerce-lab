"use client";

import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CalendarRange, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

const PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
];

/** Preset date ranges plus a custom from/to, stored in the URL (range, from, to). Dates are Africa/Lagos. */
export function DateRangeFilter({ preset, fromDay, toDay }: { preset: string; fromDay: string; toDay: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const [custom, setCustom] = useState(preset === "custom");
  const [from, setFrom] = useState(fromDay);
  const [to, setTo] = useState(toDay);
  const go = (q: string) => start(() => router.push(`${pathname}?${q}`));
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="date-range-filter">
      <div role="group" aria-label="Date range" className="inline-flex max-w-full flex-wrap rounded-lg border border-slate-200 bg-white p-0.5 shadow-sm">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            type="button"
            aria-pressed={preset === p.key && !custom}
            onClick={() => {
              setCustom(false);
              go(`range=${p.key}`);
            }}
            className={cn("whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm", preset === p.key && !custom ? "bg-slate-900 font-medium text-white" : "text-slate-600 hover:bg-slate-100")}
            data-testid={`range-${p.key}`}
          >
            {p.label}
          </button>
        ))}
        <button type="button" aria-pressed={custom} onClick={() => setCustom(true)} className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm", custom ? "bg-slate-900 font-medium text-white" : "text-slate-600 hover:bg-slate-100")} data-testid="range-custom">
          <CalendarRange className="h-4 w-4" /> Custom
        </button>
      </div>
      {custom && (
        <form
          className="flex flex-wrap items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (from && to) go(`range=custom&from=${from}&to=${to}`);
          }}
        >
          <label className="sr-only" htmlFor="range-from">From</label>
          <input id="range-from" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" />
          <span className="text-slate-400">→</span>
          <label className="sr-only" htmlFor="range-to">To</label>
          <input id="range-to" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" />
          <button type="submit" className="h-9 rounded-lg bg-brand-600 px-3 text-sm font-medium text-white hover:bg-brand-700" data-testid="range-apply">
            Apply
          </button>
        </form>
      )}
      {pending && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-label="Loading" />}
    </div>
  );
}

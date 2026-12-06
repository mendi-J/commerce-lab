"use client";

import { Lock } from "lucide-react";
import { cn } from "@/lib/cn";
import { NOTIFICATION_CATEGORIES, type NotificationPrefs } from "./constants";

function Toggle({ checked, onChange, disabled, label, testId }: { checked: boolean; onChange: (v: boolean) => void; disabled?: boolean; label: string; testId?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      data-testid={testId}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60",
        checked ? "bg-brand-600" : "bg-slate-300",
      )}
    >
      <span className={cn("inline-block h-5 w-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
    </button>
  );
}

/** Per-category in-app / email switches. Security alerts can't be turned off. */
export function NotificationPrefsTable({ value, onChange }: { value: NotificationPrefs; onChange: (v: NotificationPrefs) => void }) {
  const set = (key: keyof NotificationPrefs, channel: "inApp" | "email", v: boolean) => onChange({ ...value, [key]: { ...value[key], [channel]: v } });
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200">
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
        <span>Category</span>
        <span className="w-11 text-center">In-app</span>
        <span className="w-11 text-center">Email</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {NOTIFICATION_CATEGORIES.map((c) => (
          <li key={c.key} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-6 px-4 py-3">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-medium text-slate-900">
                {c.label}
                {c.locked && <Lock className="h-3.5 w-3.5 text-slate-400" aria-label="Always on" />}
              </p>
              <p className="text-xs text-slate-500">{c.locked ? `${c.description}. Always on to keep your account safe.` : c.description}</p>
            </div>
            <Toggle label={`${c.label} in-app`} checked={c.locked ? true : value[c.key]?.inApp ?? true} disabled={c.locked} onChange={(v) => set(c.key, "inApp", v)} testId={`pref-${c.key}-inapp`} />
            <Toggle label={`${c.label} email`} checked={c.locked ? true : value[c.key]?.email ?? true} disabled={c.locked} onChange={(v) => set(c.key, "email", v)} testId={`pref-${c.key}-email`} />
          </li>
        ))}
      </ul>
    </div>
  );
}

import { Check } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDateTime } from "@/lib/format";

export type TimelineEntry = { key: string; title: React.ReactNode; at?: Date | string | null; note?: React.ReactNode; tone?: "done" | "current" | "upcoming" | "error" };

/** Vertical event timeline used for order history, tracking, payment attempts and refund events. */
export function Timeline({ entries, testId }: { entries: TimelineEntry[]; testId?: string }) {
  return (
    <ol className="relative space-y-5" data-testid={testId}>
      {entries.map((e, i) => {
        const tone = e.tone ?? "done";
        return (
          <li key={e.key} className="relative flex gap-3">
            {i < entries.length - 1 && <span className={cn("absolute left-[11px] top-6 h-[calc(100%+4px)] w-px", tone === "done" ? "bg-brand-300" : "bg-slate-200")} aria-hidden />}
            <span
              className={cn(
                "relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2",
                tone === "done" && "border-brand-600 bg-brand-600 text-white",
                tone === "current" && "border-brand-600 bg-white",
                tone === "upcoming" && "border-slate-300 bg-white",
                tone === "error" && "border-red-500 bg-red-500 text-white",
              )}
              aria-hidden
            >
              {tone === "done" && <Check className="h-3.5 w-3.5" />}
              {tone === "current" && <span className="h-2 w-2 rounded-full bg-brand-600" />}
              {tone === "error" && <span className="text-xs font-bold">!</span>}
            </span>
            <div className="min-w-0 pb-1">
              <p className={cn("text-sm font-medium", tone === "upcoming" ? "text-slate-400" : "text-slate-900")}>{e.title}</p>
              {e.at && <p className="text-xs text-slate-500">{formatDateTime(e.at)}</p>}
              {e.note && <div className="mt-0.5 text-sm text-slate-600">{e.note}</div>}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

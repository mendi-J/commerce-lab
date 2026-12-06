"use client";

import Link from "next/link";
import { CheckCircle2, CircleSlash, XCircle } from "lucide-react";
import type { RunView } from "@/server/test-lab";
import { Dialog } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/cn";

export const fmtMs = (ms: number | null | undefined) => (ms == null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10000 ? 2 : 1)} s`);
export const fmtTime = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "medium" });

export function RunDetailDialog({ run, onClose }: { run: RunView | null; onClose: () => void }) {
  const r = run?.result;
  return (
    <Dialog open={!!run} onClose={onClose} size="lg" title={run ? `${run.title}` : ""} description={run ? `${run.reference} · ${fmtTime(run.startedAt)}` : undefined}>
      {run && r && (
        <div className="space-y-5 text-sm" data-testid="testlab-run-detail">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={run.status} />
            <span className="text-slate-600">{fmtMs(run.durationMs)}</span>
            <span className="text-slate-400">·</span>
            <span className="text-slate-600">Triggered by {run.triggeredBy ?? "unknown"}</span>
            <span className="text-slate-400">·</span>
            <code className="text-xs text-slate-500">{run.scenarioKey}</code>
          </div>
          <div className="rounded-lg bg-slate-50 p-3">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Expected</p>
            <p className="mt-0.5 text-slate-800">{r.expected}</p>
            {r.summary && <p className="mt-2 text-slate-700">{r.summary}</p>}
            {r.error && <p className="mt-2 font-medium text-red-700">{r.error}</p>}
            {r.params && <p className="mt-2 text-xs text-slate-500">Parameters: {Object.entries(r.params).map(([k, v]) => `${k}=${v}`).join(", ")}</p>}
          </div>
          <section>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Steps</h3>
            <ol className="space-y-1.5">
              {r.steps.map((s, i) => {
                const Icon = s.status === "passed" ? CheckCircle2 : s.status === "failed" ? XCircle : CircleSlash;
                return (
                  <li key={i} className="flex gap-2">
                    <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", s.status === "passed" ? "text-emerald-600" : s.status === "failed" ? "text-red-600" : "text-slate-400")} aria-label={s.status} />
                    <div className="min-w-0 flex-1">
                      <p className="text-slate-900">
                        {s.name} <span className="text-xs text-slate-400">{s.durationMs ? fmtMs(s.durationMs) : ""}</span>
                      </p>
                      {s.detail && <p className="break-words text-xs text-slate-600">{s.detail}</p>}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
          {r.entities.length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Created and touched records</h3>
              <ul className="flex flex-wrap gap-2">
                {r.entities.map((e) => (
                  <li key={`${e.type}-${e.id}`}>
                    {e.href ? (
                      <Link href={e.href} className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-xs hover:border-brand-300 hover:text-brand-700">
                        <span className="text-slate-500">{e.type}</span> {e.label}
                      </Link>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2 py-1 text-xs">
                        <span className="text-slate-500">{e.type}</span> {e.label}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {Object.keys(r.observations).length > 0 && (
            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Observations</h3>
              <pre className="max-h-48 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(r.observations, null, 2)}</pre>
            </section>
          )}
          <details>
            <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-800">Raw result JSON</summary>
            <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-slate-900 p-3 text-xs text-slate-100">{JSON.stringify(run, null, 2)}</pre>
          </details>
        </div>
      )}
    </Dialog>
  );
}

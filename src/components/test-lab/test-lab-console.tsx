"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Activity, Gauge, Globe, Loader2, Play, Route, Timer, X } from "lucide-react";
import type { Category, RunView, ScenarioDef } from "@/server/test-lab";
import { api, ApiError } from "@/lib/client";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, EmptyState, Table, Td, Th } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { runHttpScenario, runNetworkInterruption, runResourceFailure, type Observed } from "./browser-scenarios";
import { useExceptionProbe } from "./exception-probe";
import { fmtMs, fmtTime, RunDetailDialog } from "./run-detail";

type Simulation = { area: string; delayMs: number; until: string };
type History = { items: RunView[]; total: number; page: number; pageSize: number; counts: Record<string, number> };
type LiveState = { status: "running" | "PASSED" | "FAILED" | "error"; message?: string; run?: RunView; startedAt: number };

const ICONS: Record<Category, React.ComponentType<{ className?: string }>> = { api: Globe, application: Activity, performance: Gauge, journey: Route };
const ORDER: Category[] = ["api", "application", "performance", "journey"];
const AREA_LABEL: Record<string, string> = { homepage: "Homepage", search: "Search", productDetail: "Product pages", cart: "Cart", checkout: "Checkout", api: "Delayed API" };

export function TestLabConsole({ scenarios, categories, initialSimulations, initialLastRuns, initialHistory }: { scenarios: ScenarioDef[]; categories: Record<Category, string>; initialSimulations: Simulation[]; initialLastRuns: Record<string, RunView>; initialHistory: History }) {
  const toast = useToast();
  const probe = useExceptionProbe();
  const [live, setLive] = useState<Record<string, LiveState>>({});
  const [lastRuns, setLastRuns] = useState(initialLastRuns);
  const [params, setParams] = useState<Record<string, Record<string, number>>>(() => Object.fromEntries(scenarios.map((s) => [s.key, Object.fromEntries((s.params ?? []).map((p) => [p.key, p.default]))])));
  const [sims, setSims] = useState(initialSimulations);
  const [history, setHistory] = useState(initialHistory);
  const [filter, setFilter] = useState<{ category: string; status: string; page: number }>({ category: "", status: "", page: 1 });
  const [historyLoading, setHistoryLoading] = useState(false);
  const [detail, setDetail] = useState<RunView | null>(null);
  const [tab, setTab] = useState<Category>("api");
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const loadHistory = useCallback(async (f: typeof filter) => {
    setHistoryLoading(true);
    try {
      const q = new URLSearchParams({ page: String(f.page), pageSize: "15", ...(f.category ? { category: f.category } : {}), ...(f.status ? { status: f.status } : {}) });
      setHistory(await api<History>(`/api/v1/test-lab/runs?${q}`));
    } catch (err) {
      toast({ tone: "error", title: "Couldn't load run history", description: err instanceof ApiError ? err.message : undefined });
    } finally {
      setHistoryLoading(false);
    }
  }, [toast]);

  const refreshSims = useCallback(async () => {
    try {
      setSims((await api<{ items: Simulation[] }>("/api/v1/test-lab/simulations")).items);
    } catch {
      /* non-critical */
    }
  }, []);

  const record = (def: ScenarioDef, observed: Observed, p: Record<string, number>) => api<RunView>("/api/v1/test-lab/runs", { body: { scenarioKey: def.key, params: Object.keys(p).length ? p : undefined, observed } });

  const run = async (def: ScenarioDef) => {
    if (live[def.key]?.status === "running") return;
    const p = params[def.key] ?? {};
    setLive((l) => ({ ...l, [def.key]: { status: "running", startedAt: Date.now() } }));
    try {
      let result: RunView;
      if (def.runner === "server") {
        result = await api<RunView>(`/api/v1/test-lab/scenarios/${def.key}`, { body: { params: p } });
      } else if (def.runner === "http") {
        result = await record(def, await runHttpScenario(def, p), p);
      } else {
        const observed = def.key === "app.js_exception" ? await probe.run() : def.key === "app.network_interruption" ? await runNetworkInterruption() : await runResourceFailure();
        result = await record(def, observed, p);
      }
      setLive((l) => ({ ...l, [def.key]: { status: result.status as "PASSED" | "FAILED", run: result, startedAt: l[def.key]?.startedAt ?? Date.now() } }));
      setLastRuns((r) => ({ ...r, [def.key]: result }));
      toast({ tone: result.status === "PASSED" ? "success" : "error", title: `${def.title}: ${result.status === "PASSED" ? "passed" : "failed"}`, description: result.result.error ?? `${result.reference} · ${fmtMs(result.durationMs)}` });
      if (def.category === "performance") void refreshSims();
      void loadHistory({ ...filter, page: 1 });
      setFilter((f) => ({ ...f, page: 1 }));
    } catch (err) {
      const message = err instanceof ApiError ? err.message : (err as Error).message;
      setLive((l) => ({ ...l, [def.key]: { status: "error", message, startedAt: l[def.key]?.startedAt ?? Date.now() } }));
      toast({ tone: "error", title: `${def.title} could not run`, description: message });
    }
  };

  const runAll = async (category: Category) => {
    for (const def of scenarios.filter((s) => s.category === category)) await run(def);
  };

  const clearSim = async (area?: string) => {
    try {
      setSims((await api<{ items: Simulation[] }>(`/api/v1/test-lab/simulations${area ? `?area=${area}` : ""}`, { method: "DELETE" })).items);
      toast({ tone: "success", title: area ? `${AREA_LABEL[area] ?? area} delay cleared` : "All delays cleared" });
    } catch (err) {
      toast({ tone: "error", title: "Couldn't clear the simulation", description: err instanceof ApiError ? err.message : undefined });
    }
  };

  const activeSims = sims.filter((s) => new Date(s.until).getTime() > now);
  const grouped = useMemo(() => Object.fromEntries(ORDER.map((c) => [c, scenarios.filter((s) => s.category === c)])) as Record<Category, ScenarioDef[]>, [scenarios]);
  const anyRunning = Object.values(live).some((l) => l.status === "running");

  return (
    <div className="space-y-6">
      {activeSims.length > 0 && (
        <Card className="border-amber-300 bg-amber-50/60" data-testid="testlab-simulations">
          <div className="flex flex-wrap items-center gap-3 px-4 py-3">
            <Timer className="h-5 w-5 text-amber-700" aria-hidden />
            <p className="text-sm font-medium text-amber-900">Performance simulations active — real customers experience these delays.</p>
            <Button size="sm" variant="outline" className="ml-auto" onClick={() => clearSim()} data-testid="testlab-clear-simulations">
              Clear all
            </Button>
          </div>
          <ul className="flex flex-wrap gap-2 px-4 pb-3">
            {activeSims.map((s) => {
              const left = Math.max(0, Math.round((new Date(s.until).getTime() - now) / 1000));
              return (
                <li key={s.area} className="inline-flex items-center gap-2 rounded-full border border-amber-300 bg-white px-3 py-1 text-sm text-amber-900">
                  <span className="font-medium">{AREA_LABEL[s.area] ?? s.area}</span>
                  <span>+{fmtMs(s.delayMs)}</span>
                  <span className="tabular-nums text-amber-700">
                    {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")} left
                  </span>
                  <button type="button" onClick={() => clearSim(s.area)} aria-label={`Clear ${AREA_LABEL[s.area] ?? s.area} delay`} className="text-amber-700 hover:text-amber-950">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <div>
        <div className="flex flex-wrap items-center gap-1 border-b border-slate-200" role="tablist" aria-label="Scenario categories">
          {ORDER.map((c) => {
            const Icon = ICONS[c];
            return (
              <button
                key={c}
                type="button"
                role="tab"
                aria-selected={tab === c}
                onClick={() => setTab(c)}
                data-testid={`testlab-tab-${c}`}
                className={cn("-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2 text-sm font-medium", tab === c ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {categories[c]}
                <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600">{grouped[c].length}</span>
              </button>
            );
          })}
          <Button size="sm" variant="outline" className="mb-1 ml-auto" disabled={anyRunning} onClick={() => runAll(tab)} data-testid={`testlab-run-all-${tab}`}>
            <Play className="h-3.5 w-3.5" aria-hidden /> Run all in this tab
          </Button>
        </div>

        <ul className="mt-4 grid gap-3 md:grid-cols-2" role="tabpanel" aria-label={categories[tab]} data-testid={`testlab-section-${tab}`}>
          {grouped[tab].map((def) => {
            const state = live[def.key];
            const last = state?.run ?? lastRuns[def.key];
            const running = state?.status === "running";
            return (
              <li key={def.key}>
                <Card className="flex h-full flex-col p-4" data-testid={`testlab-scenario-${def.key}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-medium text-slate-900">{def.title}</h3>
                      <p className="mt-0.5 text-sm text-slate-600">{def.description}</p>
                    </div>
                    <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium uppercase tracking-wide text-slate-500" title={def.runner === "server" ? "Runs on the server" : "Runs in your browser"}>
                      {def.runner === "server" ? "server" : "browser"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    <span className="font-medium text-slate-600">Expected:</span> {def.expected}
                  </p>
                  {def.params && (
                    <div className="mt-3 flex flex-wrap gap-3">
                      {def.params.map((p) => (
                        <label key={p.key} className="text-xs text-slate-600">
                          {p.label} ({p.unit})
                          <input
                            type="number"
                            min={p.min}
                            max={p.max}
                            step={p.unit === "ms" ? 500 : 1}
                            value={params[def.key]?.[p.key] ?? p.default}
                            onChange={(e) => setParams((all) => ({ ...all, [def.key]: { ...all[def.key], [p.key]: Math.min(p.max, Math.max(p.min, Number(e.target.value) || 0)) } }))}
                            className="mt-1 block h-8 w-28 rounded-md border border-slate-300 px-2 text-sm"
                            data-testid={`testlab-param-${def.key}-${p.key}`}
                          />
                        </label>
                      ))}
                    </div>
                  )}
                  <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
                    <Button size="sm" onClick={() => run(def)} loading={running} data-testid={`testlab-run-${def.key}`}>
                      {!running && <Play className="h-3.5 w-3.5" aria-hidden />}
                      {running ? "Running…" : "Run"}
                    </Button>
                    <div className="min-w-0 flex-1 text-xs" data-testid="testlab-run-status" data-scenario={def.key} data-status={state?.status ?? last?.status ?? "idle"} aria-live="polite">
                      {running ? (
                        <span className="inline-flex items-center gap-1.5 text-sky-700">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Running for {Math.max(0, Math.round((now - state.startedAt) / 1000))}s
                        </span>
                      ) : state?.status === "error" ? (
                        <span className="text-red-700">Couldn&apos;t run: {state.message}</span>
                      ) : last ? (
                        <button type="button" onClick={() => setDetail(last)} className="inline-flex max-w-full items-center gap-2 text-left hover:underline">
                          <StatusBadge status={last.status} />
                          <span className="truncate text-slate-600">
                            {last.reference} · {fmtMs(last.durationMs)} · {new Date(last.startedAt).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos" })}
                          </span>
                        </button>
                      ) : (
                        <span className="text-slate-400">Not run yet</span>
                      )}
                    </div>
                  </div>
                  {def.key === "app.js_exception" && probe.element && <div className="mt-2">{probe.element}</div>}
                </Card>
              </li>
            );
          })}
        </ul>
      </div>

      <Card data-testid="testlab-history">
        <CardHeader
          title="Run history"
          description={`${history.total} run${history.total === 1 ? "" : "s"} · ${history.counts.PASSED ?? 0} passed · ${history.counts.FAILED ?? 0} failed`}
          action={
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Filter by category"
                value={filter.category}
                onChange={(e) => {
                  const f = { ...filter, category: e.target.value, page: 1 };
                  setFilter(f);
                  void loadHistory(f);
                }}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                data-testid="testlab-history-category"
              >
                <option value="">All categories</option>
                {ORDER.map((c) => (
                  <option key={c} value={c}>
                    {categories[c]}
                  </option>
                ))}
              </select>
              <select
                aria-label="Filter by status"
                value={filter.status}
                onChange={(e) => {
                  const f = { ...filter, status: e.target.value, page: 1 };
                  setFilter(f);
                  void loadHistory(f);
                }}
                className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
                data-testid="testlab-history-status"
              >
                <option value="">Any status</option>
                <option value="PASSED">Passed</option>
                <option value="FAILED">Failed</option>
                <option value="RUNNING">Running</option>
              </select>
            </div>
          }
        />
        {history.items.length === 0 ? (
          <EmptyState title="No runs yet" description="Run a scenario above and it will appear here." className="py-12" />
        ) : (
          <div className={cn(historyLoading && "opacity-60")}>
            <Table>
              <thead>
                <tr>
                  <Th>Status</Th>
                  <Th>Scenario</Th>
                  <Th>Started</Th>
                  <Th className="text-right">Duration</Th>
                  <Th>Reference</Th>
                  <Th>Triggered by</Th>
                </tr>
              </thead>
              <tbody>
                {history.items.map((r) => (
                  <tr key={r.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setDetail(r)} data-testid="testlab-history-row">
                    <Td>
                      <StatusBadge status={r.status} />
                    </Td>
                    <Td>
                      <p className="font-medium text-slate-900">{r.title}</p>
                      <p className="text-xs text-slate-500">{categories[r.category as Category] ?? r.category}</p>
                    </Td>
                    <Td className="whitespace-nowrap text-slate-600">{fmtTime(r.startedAt)}</Td>
                    <Td className="text-right tabular-nums">{fmtMs(r.durationMs)}</Td>
                    <Td>
                      <button type="button" className="font-mono text-xs text-brand-700 hover:underline" onClick={(e) => (e.stopPropagation(), setDetail(r))}>
                        {r.reference}
                      </button>
                    </Td>
                    <Td className="whitespace-nowrap">{r.triggeredBy ?? "—"}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="flex items-center justify-between px-4 py-3 text-sm text-slate-500">
              <span>
                Page {history.page} of {Math.max(1, Math.ceil(history.total / history.pageSize))}
              </span>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" disabled={history.page <= 1 || historyLoading} onClick={() => { const f = { ...filter, page: filter.page - 1 }; setFilter(f); void loadHistory(f); }}>
                  Previous
                </Button>
                <Button size="sm" variant="outline" disabled={history.page * history.pageSize >= history.total || historyLoading} onClick={() => { const f = { ...filter, page: filter.page + 1 }; setFilter(f); void loadHistory(f); }}>
                  Next
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>

      <RunDetailDialog run={detail} onClose={() => setDetail(null)} />
    </div>
  );
}

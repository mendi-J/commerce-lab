"use client";

import type { ScenarioDef } from "@/server/test-lab";

/**
 * Scenarios that must run in the admin's browser: HTTP failures observed from the client, and
 * client-side failures (network, resources). The browser reports what it saw; the server judges
 * HTTP outcomes itself and persists every run.
 */

export type BrowserStep = { name: string; status: "passed" | "failed" | "skipped"; durationMs: number; detail?: string };
export type Observed = {
  httpStatus?: number;
  requestId?: string | null;
  errorCode?: string | null;
  message?: string | null;
  retryAfter?: string | null;
  durationMs: number;
  passed?: boolean;
  steps?: BrowserStep[];
  details?: Record<string, string | number | boolean | null>;
};

export const httpPath = (key: string) => `/api/v1/test-lab/http/${key.replace("http.", "").replace(/_/g, "-")}`;

export async function runHttpScenario(def: ScenarioDef, params: Record<string, number>): Promise<Observed> {
  const qs = params.delayMs !== undefined ? `?delayMs=${params.delayMs}` : "";
  const post = def.key === "http.validation";
  const started = performance.now();
  try {
    const res = await fetch(`${httpPath(def.key)}${qs}`, {
      method: post ? "POST" : "GET",
      credentials: "same-origin",
      headers: post ? { "content-type": "application/json" } : undefined,
      // Deliberately invalid: bad email, zero quantity, unknown delivery method.
      body: post ? JSON.stringify({ email: "not-an-email", quantity: 0, deliveryMethod: "TELEPORT" }) : undefined,
    });
    const text = await res.text();
    const durationMs = Math.round(performance.now() - started);
    let payload: { error?: { code?: string; message?: string; requestId?: string } } = {};
    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      /* non-JSON body */
    }
    return {
      httpStatus: res.status,
      requestId: res.headers.get("x-request-id") ?? payload.error?.requestId ?? null,
      errorCode: payload.error?.code ?? null,
      message: payload.error?.message ?? (res.ok ? "OK" : null),
      retryAfter: res.headers.get("retry-after"),
      durationMs,
    };
  } catch (err) {
    return { durationMs: Math.round(performance.now() - started), message: (err as Error).message };
  }
}

async function timed<T>(fn: () => Promise<T>) {
  const t = performance.now();
  try {
    return { value: await fn(), error: null as unknown, ms: Math.round(performance.now() - t) };
  } catch (error) {
    return { value: null as T | null, error, ms: Math.round(performance.now() - t) };
  }
}

export async function runNetworkInterruption(): Promise<Observed> {
  const started = performance.now();
  const steps: BrowserStep[] = [];

  // 1. A request that is cut off mid-flight.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 300);
  const aborted = await timed(() => fetch(`${httpPath("http.slow")}?delayMs=5000`, { signal: controller.signal, credentials: "same-origin" }));
  clearTimeout(timer);
  const abortOk = (aborted.error as Error | null)?.name === "AbortError";
  steps.push({ name: "Abort an in-flight request after 300 ms", status: abortOk ? "passed" : "failed", durationMs: aborted.ms, detail: aborted.error ? `${(aborted.error as Error).name}: ${(aborted.error as Error).message}` : "Request completed unexpectedly" });

  // 2. A host that cannot be reached.
  const unreachable = await timed(() => fetch(`http://127.0.0.1:9/commercelab-test-lab-${Date.now()}`, { mode: "no-cors", cache: "no-store" }));
  const netOk = unreachable.error instanceof TypeError;
  steps.push({ name: "Call an unreachable host", status: netOk ? "passed" : "failed", durationMs: unreachable.ms, detail: unreachable.error ? `${(unreachable.error as Error).name}: ${(unreachable.error as Error).message}` : "Request unexpectedly succeeded" });

  // 3. How the app's own API client reports it to customers.
  steps.push({ name: "Customer-facing message", status: "passed", durationMs: 0, detail: "“We couldn't reach the server. Check your connection and try again.” (NETWORK_ERROR)" });

  return {
    durationMs: Math.round(performance.now() - started),
    passed: abortOk && netOk,
    steps,
    details: { online: navigator.onLine, connection: (navigator as Navigator & { connection?: { effectiveType?: string } }).connection?.effectiveType ?? null },
  };
}

export async function runResourceFailure(): Promise<Observed> {
  const started = performance.now();
  const steps: BrowserStep[] = [];
  const src = `/test-lab/missing-asset-${Date.now()}.png`;
  const img = await new Promise<{ ok: boolean; ms: number; event: string }>((resolve) => {
    const t = performance.now();
    const el = new Image();
    const done = (ok: boolean, event: string) => resolve({ ok, ms: Math.round(performance.now() - t), event });
    el.onerror = () => done(true, "error");
    el.onload = () => done(false, "load");
    setTimeout(() => done(false, "timeout"), 8000);
    el.src = src;
  });
  steps.push({ name: `Load image ${src}`, status: img.ok ? "passed" : "failed", durationMs: img.ms, detail: img.ok ? "onerror fired; the UI can fall back to a placeholder" : `Unexpected ${img.event}` });
  const head = await timed(() => fetch(src, { method: "HEAD", cache: "no-store" }));
  const status = (head.value as Response | null)?.status ?? null;
  steps.push({ name: "Confirm the asset is missing on the server", status: status === 404 ? "passed" : "failed", durationMs: head.ms, detail: status ? `HTTP ${status}` : String(head.error) });
  return { durationMs: Math.round(performance.now() - started), passed: img.ok && status === 404, steps, details: { src } };
}

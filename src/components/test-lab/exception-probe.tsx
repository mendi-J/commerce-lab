"use client";

import { Component, useCallback, useRef, useState } from "react";
import type { BrowserStep, Observed } from "./browser-scenarios";

/** Local error boundary: contains the deliberate render error so the rest of the page keeps working. */
class CaptureBoundary extends Component<{ onCaught: (e: Error) => void; children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    this.props.onCaught(error);
  }
  render() {
    if (this.state.error) {
      return (
        <p className="rounded-md bg-red-50 px-2 py-1 text-xs text-red-700" role="status">
          Error boundary caught: {this.state.error.message}
        </p>
      );
    }
    return this.props.children;
  }
}

function Bomb({ message }: { message: string }): React.ReactNode {
  throw new Error(message);
}

/**
 * Throws a render error inside a local error boundary, an uncaught error from a timer and an
 * unhandled promise rejection, and reports whether each was captured.
 */
export function useExceptionProbe() {
  const [probe, setProbe] = useState<{ id: number; message: string } | null>(null);
  const caught = useRef<((e: Error) => void) | null>(null);

  const run = useCallback(async (): Promise<Observed> => {
    const started = performance.now();
    const steps: BrowserStep[] = [];
    const stamp = Date.now();

    // 1. Render error inside an error boundary.
    let t = performance.now();
    const renderError = await new Promise<Error | null>((resolve) => {
      caught.current = resolve;
      setProbe({ id: stamp, message: `Test Lab render error ${stamp}` });
      setTimeout(() => resolve(null), 3000);
    });
    steps.push({ name: "Throw during render inside an error boundary", status: renderError ? "passed" : "failed", durationMs: Math.round(performance.now() - t), detail: renderError ? `Captured: ${renderError.message}` : "Boundary did not report the error" });

    // 2. Uncaught error thrown from a timer.
    t = performance.now();
    const uncaught = await new Promise<string | null>((resolve) => {
      const onError = (e: ErrorEvent) => {
        if (!String(e.message).includes(`Test Lab uncaught ${stamp}`)) return;
        e.preventDefault();
        window.removeEventListener("error", onError);
        resolve(e.message);
      };
      window.addEventListener("error", onError);
      setTimeout(() => {
        throw new Error(`Test Lab uncaught ${stamp}`);
      }, 0);
      setTimeout(() => (window.removeEventListener("error", onError), resolve(null)), 3000);
    });
    steps.push({ name: "Throw an uncaught error from setTimeout", status: uncaught ? "passed" : "failed", durationMs: Math.round(performance.now() - t), detail: uncaught ? `window.onerror captured: ${uncaught}` : "Not captured" });

    // 3. Unhandled promise rejection.
    t = performance.now();
    const rejection = await new Promise<string | null>((resolve) => {
      const onRejection = (e: PromiseRejectionEvent) => {
        const msg = e.reason instanceof Error ? e.reason.message : String(e.reason);
        if (!msg.includes(`Test Lab rejection ${stamp}`)) return;
        e.preventDefault();
        window.removeEventListener("unhandledrejection", onRejection);
        resolve(msg);
      };
      window.addEventListener("unhandledrejection", onRejection);
      void Promise.reject(new Error(`Test Lab rejection ${stamp}`));
      setTimeout(() => (window.removeEventListener("unhandledrejection", onRejection), resolve(null)), 3000);
    });
    steps.push({ name: "Leave a promise rejection unhandled", status: rejection ? "passed" : "failed", durationMs: Math.round(performance.now() - t), detail: rejection ? `unhandledrejection captured: ${rejection}` : "Not captured" });

    setTimeout(() => setProbe(null), 4000);
    return {
      durationMs: Math.round(performance.now() - started),
      passed: !!renderError && !!uncaught && !!rejection,
      steps,
      details: { renderError: renderError?.message ?? null, uncaught, rejection },
    };
  }, []);

  const element = probe ? (
    <CaptureBoundary key={probe.id} onCaught={(e) => caught.current?.(e)}>
      <Bomb message={probe.message} />
    </CaptureBoundary>
  ) : null;

  return { run, element };
}

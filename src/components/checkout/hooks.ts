"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import type { Payment } from "./types";

/** Seconds remaining until `until` (null when no deadline). Ticks every second. */
export function useCountdown(until: string | null | undefined) {
  const target = until ? Date.parse(until) : null;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!target) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [target]);
  if (!target) return null;
  return Math.max(0, Math.floor((target - now) / 1000));
}

export const formatCountdown = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

const WAITING = new Set(["INITIATED", "PENDING", "PROCESSING"]);

/**
 * PaymentStatusPoller: re-reads a payment every few seconds while it is waiting on the (simulated)
 * provider. The GET endpoint runs reconciliation, so delayed confirmations, processing timeouts and
 * expiries surface here without any other trigger.
 */
export function usePaymentPoll(payment: Payment | null, onUpdate: (p: Payment) => void, opts: { intervalMs?: number; enabled?: boolean } = {}) {
  const { intervalMs = 3000, enabled = true } = opts;
  const cb = useRef(onUpdate);
  useEffect(() => {
    cb.current = onUpdate;
  }, [onUpdate]);
  const ref = payment?.reference;
  const waiting = !!payment && WAITING.has(payment.status) && payment.status !== "INITIATED";
  useEffect(() => {
    if (!ref || !waiting || !enabled) return;
    let stopped = false;
    const ctrl = new AbortController();
    const tick = async () => {
      try {
        const fresh = await api<Payment>(`/api/v1/payments/${ref}`, { signal: ctrl.signal });
        if (!stopped) cb.current(fresh);
      } catch {
        // Transient errors are ignored; the next tick retries.
      }
    };
    const t = setInterval(tick, intervalMs);
    return () => {
      stopped = true;
      clearInterval(t);
      ctrl.abort();
    };
  }, [ref, waiting, enabled, intervalMs]);
}

/** Copies text and briefly reports success. */
export function useCopy() {
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    } catch {
      setCopied(null);
    }
  };
  return { copied, copy };
}

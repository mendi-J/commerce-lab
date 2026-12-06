"use client";

import { useCallback, useEffect, useState } from "react";

/** Countdown used to throttle "resend code" buttons. */
export function useCooldown(initial = 0) {
  const [left, setLeft] = useState(initial);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  const start = useCallback((secs = 60) => setLeft(secs), []);
  return { left, active: left > 0, start };
}

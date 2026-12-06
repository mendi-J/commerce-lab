"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-renders the server page periodically while something is still in flight (e.g. a pending payment). */
export function AutoRefresh({ intervalMs = 4000 }: { intervalMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    const t = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, intervalMs);
    return () => clearInterval(t);
  }, [router, intervalMs]);
  return null;
}

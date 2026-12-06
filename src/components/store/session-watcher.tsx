"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";

/** When any API call reports an expired session, tell the user and send them to sign in. */
export function SessionWatcher() {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  useEffect(() => {
    const onExpired = () => {
      toast({ tone: "error", title: "Your session has expired", description: "Please sign in again to continue." });
      router.push(`/login?next=${encodeURIComponent(pathname)}&expired=1`);
    };
    window.addEventListener("cl:session-expired", onExpired);
    return () => window.removeEventListener("cl:session-expired", onExpired);
  }, [router, pathname, toast]);
  return null;
}

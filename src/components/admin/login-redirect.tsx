"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { Loader2 } from "lucide-react";

/** Sends signed-out visitors to the staff login, keeping the page they asked for as `next`. */
export function LoginRedirect() {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const qs = search.toString();
  const href = `/admin/login?next=${encodeURIComponent(qs ? `${pathname}?${qs}` : pathname)}`;
  useEffect(() => router.replace(href), [router, href]);
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">
      <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Redirecting to <a href={href} className="ml-1 text-brand-700 underline">staff sign-in</a>…
    </main>
  );
}

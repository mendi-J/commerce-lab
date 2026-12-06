import Link from "next/link";
import { Store } from "lucide-react";
import { SessionWatcher } from "@/components/store/session-watcher";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-brand-50/60 via-slate-50 to-slate-50">
      <header className="container-page flex h-16 items-center justify-between">
        <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900" data-testid="auth-logo">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Store className="h-5 w-5" />
          </span>
          <span className="text-lg tracking-tight">CommerceLab</span>
        </Link>
        <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
          Continue shopping
        </Link>
      </header>
      <SessionWatcher />
      <main id="main" className="flex flex-1 items-start justify-center px-4 pb-16 pt-6 sm:pt-10">
        {children}
      </main>
      <footer className="pb-6 text-center text-xs text-slate-400">© {new Date().getFullYear()} CommerceLab · Simulated payments only — no real money moves.</footer>
    </div>
  );
}

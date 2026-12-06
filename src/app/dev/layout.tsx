import Link from "next/link";
import { Store } from "lucide-react";

export default function DevLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="container-page flex h-14 items-center justify-between">
          <Link href="/" className="flex items-center gap-2 font-semibold text-slate-900">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Store className="h-4 w-4" />
            </span>
            CommerceLab <span className="rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">Developer tools</span>
          </Link>
          <Link href="/" className="text-sm text-slate-600 hover:text-slate-900">
            Back to store
          </Link>
        </div>
      </header>
      <main id="main" className="container-page flex-1 py-8">
        {children}
      </main>
    </div>
  );
}

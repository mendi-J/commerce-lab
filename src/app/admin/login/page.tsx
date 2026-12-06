import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ShieldCheck, Store } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaff } from "@/lib/auth/rbac";
import { env } from "@/lib/env";
import { AdminLoginForm } from "@/components/admin/login-form";

export const metadata: Metadata = { title: "Staff sign in · CommerceLab Admin", robots: { index: false } };

/** Only same-site admin paths are accepted as a post-login destination. */
const safeNext = (v: string | string[] | undefined) => {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.startsWith("/admin") && !s.startsWith("//") && !s.startsWith("/admin/login") ? s : "/admin";
};

export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const sp = await searchParams;
  const next = safeNext(sp.next);
  const user = await getCurrentUser();
  if (user && isStaff(user.role)) redirect(next);
  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-slate-950 px-4 py-12">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(31,163,131,0.25),transparent_60%)]" />
      <div className="relative w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-500 text-white shadow-lg shadow-brand-500/30">
            <Store className="h-6 w-6" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-white">CommerceLab Admin</h1>
          <p className="mt-1 text-sm text-slate-400">Sign in with your staff account to manage the store.</p>
        </div>
        <div className="rounded-2xl border border-white/10 bg-white p-6 shadow-2xl sm:p-8">
          {user && !isStaff(user.role) && (
            <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              You&apos;re signed in as a customer ({user.email}). Sign in with a staff account to continue.
            </p>
          )}
          <AdminLoginForm next={next} demo={env.demoAccountsEnabled} />
        </div>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="h-3.5 w-3.5" /> Staff access is logged and audited.{" "}
          <Link href="/" className="text-slate-300 hover:text-white">
            Back to store
          </Link>
        </p>
      </div>
    </main>
  );
}

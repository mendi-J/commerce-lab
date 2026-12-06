"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import * as Icons from "lucide-react";
import { Menu, Store, X, LogOut } from "lucide-react";
import { cn } from "@/lib/cn";
import { api } from "@/lib/client";
import type { AdminNavItem } from "./nav-config";

export function AdminSidebar({ sections, user }: { sections: { section: string; items: AdminNavItem[] }[]; user: { name: string; email: string; role: string } }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const logout = async () => {
    await api("/api/v1/auth/logout", { method: "POST" }).catch(() => {});
    router.push("/admin/login");
    router.refresh();
  };
  const nav = (
    <div className="flex h-full flex-col">
      <Link href="/admin" className="flex h-16 items-center gap-2 px-5 font-semibold text-white">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-500"><Store className="h-5 w-5" /></span>
        CommerceLab <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-slate-300">{user.role === "ADMIN" ? "Admin" : "Support"}</span>
      </Link>
      <nav aria-label="Admin" className="flex-1 overflow-y-auto px-3 pb-4">
        {sections.map((s) => (
          <div key={s.section} className="mt-4">
            <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">{s.section}</p>
            <ul className="mt-1 space-y-0.5">
              {s.items.map((item) => {
                const Icon = (Icons as unknown as Record<string, React.ComponentType<{ className?: string }>>)[item.icon] ?? Icons.Circle;
                const active = item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
                return (
                  <li key={item.href}>
                    <Link href={item.href} onClick={() => setOpen(false)} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm", active ? "bg-white/10 font-medium text-white" : "text-slate-300 hover:bg-white/5 hover:text-white")}>
                      <Icon className="h-4 w-4" /> {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 p-3">
        <div className="flex items-center gap-2 px-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-500/20 text-xs font-semibold text-brand-200">{user.name.charAt(0)}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-white">{user.name}</p>
            <p className="truncate text-xs text-slate-400">{user.email}</p>
          </div>
          <button type="button" onClick={logout} aria-label="Sign out" className="rounded p-1.5 text-slate-400 hover:bg-white/10 hover:text-white">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
  return (
    <>
      <div className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-slate-200 bg-white px-4 lg:hidden">
        <button type="button" onClick={() => setOpen(true)} aria-label="Open navigation" className="rounded p-1.5 hover:bg-slate-100"><Menu className="h-5 w-5" /></button>
        <span className="font-semibold">CommerceLab Admin</span>
      </div>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 bg-slate-900 lg:block">{nav}</aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-slate-900">
            <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="absolute right-2 top-4 rounded p-1 text-slate-300 hover:bg-white/10"><X className="h-5 w-5" /></button>
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}

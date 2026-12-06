"use client";

import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";

export function MobileNav({ categories, signedIn }: { categories: { name: string; slug: string }[]; signedIn: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="md:hidden">
      <button type="button" onClick={() => setOpen(true)} aria-label="Open menu" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
        <Menu className="h-5 w-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <nav aria-label="Mobile" className="absolute inset-y-0 left-0 w-72 overflow-y-auto bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-semibold">Menu</span>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close menu" className="rounded p-1 hover:bg-slate-100">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="space-y-1 text-sm" onClick={() => setOpen(false)}>
              <li><Link href="/products" className="block rounded px-2 py-2 font-medium hover:bg-slate-50">All products</Link></li>
              {categories.map((c) => (
                <li key={c.slug}><Link href={`/categories/${c.slug}`} className="block rounded px-2 py-2 hover:bg-slate-50">{c.name}</Link></li>
              ))}
              <li className="border-t border-slate-100 pt-2" />
              {signedIn ? (
                <li><Link href="/account" className="block rounded px-2 py-2 hover:bg-slate-50">My account</Link></li>
              ) : (
                <>
                  <li><Link href="/login" className="block rounded px-2 py-2 hover:bg-slate-50">Sign in</Link></li>
                  <li><Link href="/register" className="block rounded px-2 py-2 hover:bg-slate-50">Create account</Link></li>
                </>
              )}
            </ul>
          </nav>
        </div>
      )}
    </div>
  );
}

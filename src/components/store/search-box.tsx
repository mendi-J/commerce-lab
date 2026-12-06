"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { useState } from "react";

export function SearchBox() {
  const router = useRouter();
  const params = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault();
        const term = q.trim();
        router.push(term ? `/search?q=${encodeURIComponent(term)}` : "/products");
      }}
      className="relative w-full max-w-xl"
    >
      <label htmlFor="site-search" className="sr-only">Search products</label>
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
      <input
        id="site-search"
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search phones, laptops, fashion, groceries…"
        className="h-10 w-full rounded-full border border-slate-300 bg-slate-50 pl-9 pr-24 text-sm focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/20"
      />
      <button type="submit" className="absolute right-1 top-1 h-8 rounded-full bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">Search</button>
    </form>
  );
}

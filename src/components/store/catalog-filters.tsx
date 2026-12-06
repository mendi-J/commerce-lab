"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";

type Props = {
  categories: { name: string; slug: string; productCount: number }[];
  brands: { brand: string; count: number }[];
  activeCategory?: string;
  categoryLinks?: boolean;
};

export function CatalogFilters({ categories, brands, activeCategory, categoryLinks = true }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [minPrice, setMinPrice] = useState(params.get("minPrice") ?? "");
  const [maxPrice, setMaxPrice] = useState(params.get("maxPrice") ?? "");
  const selectedBrands = (params.get("brand") ?? "").split(",").filter(Boolean);

  const update = (patch: Record<string, string | null>) => {
    const sp = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === "") sp.delete(k);
      else sp.set(k, v);
    }
    sp.delete("page");
    start(() => router.push(`${pathname}?${sp.toString()}`, { scroll: false }));
  };
  const toggleBrand = (b: string) => {
    const next = selectedBrands.includes(b) ? selectedBrands.filter((x) => x !== b) : [...selectedBrands, b];
    update({ brand: next.join(",") || null });
  };
  const activeCount = ["brand", "minPrice", "maxPrice", "minRating", "inStock"].filter((k) => params.get(k)).length;

  const panel = (
    <div className={cn("space-y-6", pending && "opacity-60")} data-testid="filters">
      {categoryLinks && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Category</h3>
          <ul className="mt-2 space-y-1 text-sm">
            <li>
              <Link href={`/products${params.get("q") ? `?q=${encodeURIComponent(params.get("q")!)}` : ""}`} className={cn("block rounded px-2 py-1 hover:bg-slate-100", !activeCategory && "bg-brand-50 font-medium text-brand-800")}>All categories</Link>
            </li>
            {categories.map((c) => (
              <li key={c.slug}>
                <Link href={`/categories/${c.slug}`} className={cn("flex justify-between rounded px-2 py-1 hover:bg-slate-100", activeCategory === c.slug && "bg-brand-50 font-medium text-brand-800")}>
                  <span>{c.name}</span>
                  <span className="text-slate-400">{c.productCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Price (₦)</h3>
        <form
          className="mt-2 flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            update({ minPrice: minPrice || null, maxPrice: maxPrice || null });
          }}
        >
          <input aria-label="Minimum price" inputMode="numeric" value={minPrice} onChange={(e) => setMinPrice(e.target.value.replace(/\D/g, ""))} placeholder="Min" className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm" />
          <span className="text-slate-400">–</span>
          <input aria-label="Maximum price" inputMode="numeric" value={maxPrice} onChange={(e) => setMaxPrice(e.target.value.replace(/\D/g, ""))} placeholder="Max" className="h-9 w-full rounded-lg border border-slate-300 px-2 text-sm" />
          <Button type="submit" size="sm" variant="outline">Go</Button>
        </form>
      </div>
      {brands.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Brand</h3>
          <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto pr-1 text-sm">
            {brands.map((b) => (
              <li key={b.brand}>
                <label className="flex cursor-pointer items-center gap-2">
                  <input type="checkbox" checked={selectedBrands.includes(b.brand)} onChange={() => toggleBrand(b.brand)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
                  <span className="flex-1 text-slate-700">{b.brand}</span>
                  <span className="text-xs text-slate-400">{b.count}</span>
                </label>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div>
        <h3 className="text-sm font-semibold text-slate-900">Customer rating</h3>
        <div className="mt-2 space-y-1 text-sm">
          {[4, 3, 2].map((r) => (
            <label key={r} className="flex cursor-pointer items-center gap-2">
              <input type="radio" name="minRating" checked={params.get("minRating") === String(r)} onChange={() => update({ minRating: String(r) })} className="h-4 w-4 border-slate-300 text-brand-600" />
              {r}★ & up
            </label>
          ))}
          {params.get("minRating") && (
            <button type="button" className="text-xs text-brand-700 hover:underline" onClick={() => update({ minRating: null })}>Clear rating</button>
          )}
        </div>
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" checked={params.get("inStock") === "true"} onChange={(e) => update({ inStock: e.target.checked ? "true" : null })} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
        In stock only
      </label>
      {activeCount > 0 && (
        <Button variant="ghost" size="sm" onClick={() => { setMinPrice(""); setMaxPrice(""); update({ brand: null, minPrice: null, maxPrice: null, minRating: null, inStock: null }); }}>
          <X className="h-4 w-4" /> Clear all filters
        </Button>
      )}
    </div>
  );

  return (
    <>
      <div className="lg:hidden">
        <Button variant="outline" size="sm" onClick={() => setMobileOpen((o) => !o)} aria-expanded={mobileOpen}>
          <SlidersHorizontal className="h-4 w-4" /> Filters {activeCount ? `(${activeCount})` : ""}
        </Button>
        {mobileOpen && <div className="mt-3 rounded-xl border border-slate-200 bg-white p-4">{panel}</div>}
      </div>
      <aside className="hidden lg:block">{panel}</aside>
    </>
  );
}

export function SortSelect() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm text-slate-600">
      Sort by
      <select
        value={params.get("sort") ?? "relevance"}
        onChange={(e) => {
          const sp = new URLSearchParams(params.toString());
          sp.set("sort", e.target.value);
          sp.delete("page");
          router.push(`${pathname}?${sp.toString()}`, { scroll: false });
        }}
        className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm"
        data-testid="sort-select"
      >
        <option value="relevance">Recommended</option>
        <option value="popular">Most popular</option>
        <option value="newest">Newest</option>
        <option value="price_asc">Price: low to high</option>
        <option value="price_desc">Price: high to low</option>
        <option value="rating">Top rated</option>
      </select>
    </label>
  );
}

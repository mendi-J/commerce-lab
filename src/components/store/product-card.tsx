import Link from "next/link";
import type { ProductCard as P } from "@/server/catalog";
import { formatNaira } from "@/lib/format";
import { Badge, Stars } from "@/components/ui/misc";
import { ProductImage } from "./product-image";
import { AddToCartButton } from "./add-to-cart";

export function ProductCard({ product: p }: { product: P }) {
  const out = p.stock.state === "OUT_OF_STOCK";
  return (
    <article className="group flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm transition hover:shadow-md" data-testid="product-card">
      <Link href={`/products/${p.slug}`} className="relative block">
        <ProductImage src={p.image} alt={p.imageAlt} className="aspect-square" imgClassName="p-4 transition duration-300 group-hover:scale-105" />
        <div className="absolute left-2 top-2 flex flex-col gap-1">
          {p.discountPercent > 0 && <Badge tone="red">-{p.discountPercent}%</Badge>}
          {out && <Badge tone="slate">Out of stock</Badge>}
          {p.stock.state === "LOW_STOCK" && <Badge tone="amber">Only {p.stock.available} left</Badge>}
        </div>
      </Link>
      <div className="flex flex-1 flex-col p-3">
        <p className="text-xs font-medium uppercase tracking-wide text-slate-400">{p.brand}</p>
        <Link href={`/products/${p.slug}`} className="mt-0.5 line-clamp-2 text-sm font-medium text-slate-900 hover:text-brand-700">
          {p.name}
        </Link>
        <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-500">
          <Stars value={p.rating} />
          <span>({p.reviewCount})</span>
        </div>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="text-base font-semibold text-slate-900">{formatNaira(p.effectivePrice)}</span>
          {p.discountPrice && <span className="text-xs text-slate-400 line-through">{formatNaira(p.price)}</span>}
        </div>
        <div className="mt-auto pt-3">
          <AddToCartButton productId={p.id} name={p.name} disabled={out} size="sm" max={p.stock.available} />
        </div>
      </div>
    </article>
  );
}

export function ProductGrid({ products }: { products: P[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
      {products.map((p) => (
        <ProductCard key={p.id} product={p} />
      ))}
    </div>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4" aria-busy>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="aspect-square animate-pulse bg-slate-100" />
          <div className="space-y-2 p-3">
            <div className="h-3 w-1/3 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-slate-200" />
            <div className="h-4 w-1/2 animate-pulse rounded bg-slate-200" />
            <div className="h-8 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ))}
    </div>
  );
}

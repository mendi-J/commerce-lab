import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, PackageX, RotateCcw, ShieldCheck, Truck } from "lucide-react";
import { getProductBySlug, recordProductView } from "@/server/catalog";
import { reviewEligibility } from "@/server/reviews";
import { getCurrentUser } from "@/lib/auth/session";
import { getSetting, simulatedDelay } from "@/lib/settings";
import { formatNaira } from "@/lib/format";
import { Badge, Stars } from "@/components/ui/misc";
import { Gallery } from "@/components/store/gallery";
import { AddToCartButton } from "@/components/store/add-to-cart";
import { ProductGrid } from "@/components/store/product-card";
import { Reviews } from "@/components/store/reviews";

async function load(slug: string) {
  try {
    return await getProductBySlug(slug);
  } catch {
    notFound();
  }
}

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const p = await load((await params).slug);
  return { title: p.name, description: p.description.slice(0, 160) };
}

export default async function ProductPage({ params }: PageProps<"/products/[slug]">) {
  await simulatedDelay("productDetail");
  const { slug } = await params;
  const [p, user, delivery] = await Promise.all([load(slug), getCurrentUser(), getSetting("delivery")]);
  recordProductView(p.id);
  const eligibility = await reviewEligibility(user?.id ?? null, p.id);
  const out = p.stock.state === "OUT_OF_STOCK";
  return (
    <div className="container-page py-8">
      <nav aria-label="Breadcrumb" className="mb-6 text-sm text-slate-500">
        <Link href="/products" className="hover:underline">Products</Link> / <Link href={`/categories/${p.category.slug}`} className="hover:underline">{p.category.name}</Link> / <span className="text-slate-700">{p.name}</span>
      </nav>
      <div className="grid gap-10 lg:grid-cols-2">
        <Gallery images={p.images.map((i) => ({ url: i.url, alt: i.alt }))} name={p.name} />
        <div>
          <p className="text-sm font-medium uppercase tracking-wide text-brand-700">{p.brand}</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900" data-testid="product-name">{p.name}</h1>
          <a href="#reviews" className="mt-2 inline-flex items-center gap-2 text-sm text-slate-600 hover:underline">
            <Stars value={p.rating} /> {p.rating.toFixed(1)} · {p.reviewCount} review{p.reviewCount === 1 ? "" : "s"}
          </a>
          <div className="mt-5 flex items-baseline gap-3">
            <span className="text-3xl font-semibold text-slate-900" data-testid="product-price">{formatNaira(p.effectivePrice)}</span>
            {p.discountPrice && (
              <>
                <span className="text-lg text-slate-400 line-through">{formatNaira(p.price)}</span>
                <Badge tone="red">Save {p.discountPercent}%</Badge>
              </>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">VAT (7.5%) is added at checkout.</p>
          <div className="mt-5" data-testid="stock-state">
            {out ? (
              <p className="inline-flex items-center gap-2 text-sm font-medium text-red-700"><PackageX className="h-4 w-4" /> Out of stock</p>
            ) : p.stock.state === "LOW_STOCK" ? (
              <p className="inline-flex items-center gap-2 text-sm font-medium text-amber-700"><CheckCircle2 className="h-4 w-4" /> Only {p.stock.available} left in stock — order soon</p>
            ) : (
              <p className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700"><CheckCircle2 className="h-4 w-4" /> In stock</p>
            )}
          </div>
          <div className="mt-5 max-w-md">
            <AddToCartButton productId={p.id} name={p.name} disabled={out} size="lg" withQuantity max={p.stock.available} />
          </div>
          <ul className="mt-6 space-y-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
            <li className="flex gap-2"><Truck className="h-4 w-4 shrink-0 text-brand-600" /> Standard delivery {formatNaira(delivery.STANDARD.fee)} ({delivery.STANDARD.minDays}-{delivery.STANDARD.maxDays} days), free over {formatNaira(delivery.freeDeliveryThreshold)}. Express {formatNaira(delivery.EXPRESS.fee)}.</li>
            <li className="flex gap-2"><ShieldCheck className="h-4 w-4 shrink-0 text-brand-600" /> Secure simulated checkout: card, transfer, USSD or wallet.</li>
            <li className="flex gap-2"><RotateCcw className="h-4 w-4 shrink-0 text-brand-600" /> Request a refund within 14 days of delivery.</li>
          </ul>
          <div className="mt-8">
            <h2 className="text-lg font-semibold">About this product</h2>
            <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">{p.description}</p>
          </div>
          <div className="mt-6">
            <h2 className="text-lg font-semibold">Specifications</h2>
            <dl className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
              {[["SKU", p.sku], ["Category", p.category.name], ...Object.entries(p.specifications)].map(([k, v]) => (
                <div key={k} className="grid grid-cols-3 gap-2 px-4 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="col-span-2 text-slate-800">{v}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
      <Reviews slug={p.slug} rating={p.rating} reviewCount={p.reviewCount} distribution={p.ratingDistribution} eligibility={eligibility} signedIn={!!user} viewerId={user?.id} />
      {p.related.length > 0 && (
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-semibold tracking-tight">You may also like</h2>
          <ProductGrid products={p.related} />
        </section>
      )}
    </div>
  );
}

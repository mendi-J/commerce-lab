import Link from "next/link";
import { ArrowRight, BadgePercent, Sparkles, TrendingUp, Zap } from "lucide-react";
import { homepageData } from "@/server/catalog";
import { simulatedDelay } from "@/lib/settings";
import { ProductGrid } from "@/components/store/product-card";
import { ProductImage } from "@/components/store/product-image";
import { buttonClass } from "@/components/ui/button";

export const dynamic = "force-dynamic";

function Section({ title, icon: Icon, href, children }: { title: string; icon: typeof Sparkles; href: string; children: React.ReactNode }) {
  return (
    <section className="container-page mt-12">
      <div className="mb-4 flex items-end justify-between">
        <h2 className="flex items-center gap-2 text-xl font-semibold tracking-tight text-slate-900">
          <Icon className="h-5 w-5 text-brand-600" /> {title}
        </h2>
        <Link href={href} className="flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
          View all <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      {children}
    </section>
  );
}

export default async function HomePage() {
  await simulatedDelay("homepage");
  const { featured, popular, newest, categories, banners } = await homepageData();
  const hero = featured[0] ?? popular[0];
  return (
    <>
      <section className="bg-gradient-to-br from-brand-900 via-brand-800 to-slate-900 text-white">
        <div className="container-page grid items-center gap-8 py-12 md:grid-cols-2 md:py-16">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-brand-100 ring-1 ring-white/20">
              <Zap className="h-3.5 w-3.5" /> Same-week delivery across Nigeria
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-tight md:text-5xl">Everything you need, delivered to your door.</h1>
            <p className="mt-4 max-w-lg text-brand-100">Shop the latest phones, laptops, fashion, home essentials and groceries. Pay by card, bank transfer, USSD or your CommerceLab wallet.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/products" className={buttonClass("primary", "lg", "bg-white text-brand-800 hover:bg-brand-50")}>Start shopping</Link>
              <Link href="/categories/mobile-phones" className={buttonClass("outline", "lg", "border-white/40 bg-transparent text-white hover:bg-white/10")}>Shop phones</Link>
            </div>
          </div>
          {hero && (
            <Link href={`/products/${hero.slug}`} className="group relative hidden rounded-2xl bg-white/5 p-6 ring-1 ring-white/10 md:block">
              <ProductImage src={hero.image} alt={hero.name} className="aspect-[4/3] rounded-xl bg-white" imgClassName="p-6 transition group-hover:scale-105" eager />
              <div className="mt-4 flex items-center justify-between">
                <div>
                  <p className="text-xs uppercase tracking-wide text-brand-200">Featured</p>
                  <p className="font-medium">{hero.name}</p>
                </div>
                <span className="rounded-full bg-white px-3 py-1 text-sm font-semibold text-brand-800">₦{hero.effectivePrice.toLocaleString("en-NG")}</span>
              </div>
            </Link>
          )}
        </div>
      </section>

      {banners.length > 0 && (
        <section className="container-page mt-6 grid gap-3 md:grid-cols-2">
          {banners.slice(0, 2).map((b, i) => (
            <div key={b.id} className={`flex items-center gap-4 rounded-xl p-5 ${i === 0 ? "bg-amber-50 ring-1 ring-amber-200" : "bg-sky-50 ring-1 ring-sky-200"}`} data-testid="promo-banner">
              <BadgePercent className={`h-8 w-8 shrink-0 ${i === 0 ? "text-amber-600" : "text-sky-600"}`} />
              <div className="flex-1">
                <p className="font-medium text-slate-900">{b.bannerText}</p>
                <p className="text-sm text-slate-600">Use code <span className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold">{b.code}</span> at checkout</p>
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="container-page mt-12">
        <h2 className="mb-4 text-xl font-semibold tracking-tight text-slate-900">Shop by category</h2>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5 lg:grid-cols-9">
          {categories.map((c) => (
            <Link key={c.id} href={`/categories/${c.slug}`} className="group flex flex-col items-center rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm hover:border-brand-300">
              <ProductImage src={c.imageUrl} alt={c.name} className="aspect-square w-full rounded-lg bg-slate-50" imgClassName="p-2 transition group-hover:scale-110" />
              <span className="mt-2 text-xs font-medium text-slate-800">{c.name}</span>
              <span className="text-[11px] text-slate-500">{c.productCount} items</span>
            </Link>
          ))}
        </div>
      </section>

      <Section title="Featured products" icon={Sparkles} href="/products?featured=true">
        <ProductGrid products={featured.slice(0, 8)} />
      </Section>
      <Section title="Popular right now" icon={TrendingUp} href="/products?sort=popular">
        <ProductGrid products={popular.slice(0, 8)} />
      </Section>
      <Section title="Recently added" icon={Zap} href="/products?sort=newest">
        <ProductGrid products={newest.slice(0, 8)} />
      </Section>
    </>
  );
}

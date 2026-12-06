import { Suspense } from "react";
import { PackageSearch } from "lucide-react";
import { listCategories, listProducts } from "@/server/catalog";
import { AppError } from "@/lib/errors";
import { ProductGrid } from "./product-card";
import { CatalogFilters, SortSelect } from "./catalog-filters";
import { Pagination } from "@/components/ui/pagination";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";

type SP = Record<string, string | string[] | undefined>;

/** Shared listing used by /products, /categories/[slug] and /search. */
export async function CatalogPage({ searchParams, basePath, title, description, category, breadcrumb }: { searchParams: SP; basePath: string; title: string; description?: string; category?: string; breadcrumb?: React.ReactNode }) {
  const flat = Object.fromEntries(Object.entries(searchParams).map(([k, v]) => [k, Array.isArray(v) ? v.join(",") : v]).filter(([, v]) => v));
  let result: Awaited<ReturnType<typeof listProducts>>;
  try {
    result = await listProducts({ ...flat, category });
  } catch (err) {
    if (err instanceof AppError && err.code === "VALIDATION_ERROR") result = await listProducts({ category });
    else throw err;
  }
  const categories = await listCategories();
  return (
    <div className="container-page py-8">
      <PageHeader title={title} description={description ?? `${result.total} product${result.total === 1 ? "" : "s"}`} breadcrumb={breadcrumb} actions={<Suspense><SortSelect /></Suspense>} />
      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <Suspense>
          <CatalogFilters categories={categories} brands={result.facets.brands} activeCategory={category} />
        </Suspense>
        <div>
          {result.items.length === 0 ? (
            <EmptyState icon={PackageSearch} title="No products match your search" description="Try a different keyword or remove some filters." action={<ButtonLink href="/products" variant="outline">Browse all products</ButtonLink>} className="rounded-xl border border-dashed border-slate-300 bg-white" />
          ) : (
            <>
              <ProductGrid products={result.items} />
              <Pagination page={result.page} pageSize={result.pageSize} total={result.total} basePath={basePath} params={searchParams} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

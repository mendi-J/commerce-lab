import type { Metadata } from "next";
import { CatalogPage } from "@/components/store/catalog-page";

export const metadata: Metadata = { title: "All products" };

export default async function ProductsPage({ searchParams }: PageProps<"/products">) {
  const sp = await searchParams;
  const title = sp.featured === "true" ? "Featured products" : sp.q ? `Results for “${sp.q}”` : "All products";
  return <CatalogPage searchParams={sp} basePath="/products" title={title} />;
}

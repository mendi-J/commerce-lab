import type { Metadata } from "next";
import { CatalogPage } from "@/components/store/catalog-page";
import { simulatedDelay } from "@/lib/settings";

export const metadata: Metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  await simulatedDelay("search");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q : "";
  return <CatalogPage searchParams={sp} basePath="/search" title={q ? `Search results for “${q}”` : "Search products"} />;
}

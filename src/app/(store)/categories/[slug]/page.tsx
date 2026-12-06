import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getCategory } from "@/server/catalog";
import { CatalogPage } from "@/components/store/catalog-page";

async function load(slug: string) {
  try {
    return await getCategory(slug);
  } catch {
    notFound();
  }
}

export async function generateMetadata({ params }: PageProps<"/categories/[slug]">): Promise<Metadata> {
  const c = await load((await params).slug);
  return { title: c.name, description: c.description ?? undefined };
}

export default async function CategoryPage({ params, searchParams }: PageProps<"/categories/[slug]">) {
  const { slug } = await params;
  const c = await load(slug);
  return (
    <CatalogPage
      searchParams={await searchParams}
      basePath={`/categories/${slug}`}
      category={slug}
      title={c.name}
      breadcrumb={<><Link href="/products" className="hover:underline">Products</Link> / {c.name}</>}
    />
  );
}

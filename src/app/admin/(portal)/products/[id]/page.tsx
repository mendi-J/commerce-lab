import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { adminGetProduct, listCategories } from "@/server/catalog";
import { available, stockState } from "@/server/inventory";
import { PageHeader } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProductActions } from "@/components/admin/product-actions";
import { ProductForm } from "@/components/admin/product-form";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: PageProps<"/admin/products/[id]">) {
  const { id } = await params;
  await requireStaff("catalog.write", `/admin/products/${id}`);
  const [p, categories] = await Promise.all([
    adminGetProduct(id).catch((e) => {
      if (e instanceof AppError && e.status === 404) notFound();
      throw e;
    }),
    listCategories({ includeInactive: true }),
  ]);
  const specs = Object.entries((p.specifications ?? {}) as Record<string, string>).map(([key, value]) => ({ key, value: String(value) }));
  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/admin/products" className="hover:underline">Products</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{p.name} <StatusBadge status={p.status} /></span>}
        description={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-mono">{p.sku}</span>
            <span>
              <StatusBadge status={stockState(p.inventory)} /> {available(p.inventory)} available · {p.inventory?.reserved ?? 0} reserved
            </span>
            <Link href={`/admin/inventory/movements?productId=${p.id}`} className="text-brand-700 hover:underline">Stock history</Link>
            <span>Updated {formatDateTime(p.updatedAt)}</span>
          </span>
        }
        actions={
          <>
            {p.status === "ACTIVE" && (
              <Link href={`/products/${p.slug}`} target="_blank" className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50">
                <ExternalLink className="h-4 w-4" /> View in store
              </Link>
            )}
            <ProductActions id={p.id} name={p.name} status={p.status} redirectOnDelete="/admin/products" />
          </>
        }
      />
      <ProductForm
        key={p.updatedAt.toISOString()}
        categories={categories.map((c) => ({ id: c.id, name: c.name, isActive: c.isActive }))}
        initial={{
          id: p.id,
          name: p.name,
          sku: p.sku,
          brand: p.brand,
          categoryId: p.categoryId,
          description: p.description,
          price: String(p.price),
          discountPrice: p.discountPrice ? String(p.discountPrice) : "",
          status: p.status,
          isFeatured: p.isFeatured,
          images: p.images.map((i) => ({ url: i.url, alt: i.alt ?? "" })),
          specs: specs.length ? specs : [{ key: "", value: "" }],
          initialStock: "",
          lowStockThreshold: String(p.inventory?.lowStockThreshold ?? 5),
        }}
      />
    </>
  );
}

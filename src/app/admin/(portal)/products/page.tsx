import type { Metadata } from "next";
import Link from "next/link";
import { Plus, Star } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { formatNaira } from "@/lib/format";
import { adminListProducts, listCategories } from "@/server/catalog";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { FilterBar, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { ProductActions } from "@/components/admin/product-actions";
import { EmptyRow, TableCard, Thumb, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Products" };
const STATUSES = ["ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"] as const;

export default async function ProductsPage({ searchParams }: PageProps<"/admin/products">) {
  await requireStaff("catalog.write", "/admin/products");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), categoryId: sp(q.categoryId), page: sp(q.page) };
  const status = STATUSES.find((s) => s === params.status);
  const page = Math.max(1, Number(params.page) || 1);
  const [data, categories] = await Promise.all([
    adminListProducts({ q: params.q || undefined, status, categoryId: params.categoryId || undefined, page, pageSize: 20 }),
    listCategories({ includeInactive: true }),
  ]);
  return (
    <>
      <PageHeader title="Products" description={`${data.total} products in the catalogue`} actions={<ButtonLink href="/admin/products/new" data-testid="product-new"><Plus className="h-4 w-4" /> New product</ButtonLink>} />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/products" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/products">
            <FilterSearch defaultValue={params.q} placeholder="Name, SKU or brand" />
            <FilterSelect name="status" label="Status" defaultValue={params.status} options={STATUSES.map((s) => ({ value: s, label: s.charAt(0) + s.slice(1).toLowerCase() }))} />
            <FilterSelect name="categoryId" label="Category" defaultValue={params.categoryId} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Product</Th><Th>Category</Th><Th className="text-right">Price</Th><Th>Stock</Th><Th className="text-right">Sold</Th><Th>Status</Th><Th className="text-right">Actions</Th></tr>
          </thead>
          <tbody data-testid="products-table">
            {data.items.length === 0 && <EmptyRow colSpan={7} />}
            {data.items.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/products/${p.id}`} className="flex items-center gap-3">
                    <Thumb src={p.image} alt={p.imageAlt} />
                    <span className="min-w-0">
                      <span className="flex items-center gap-1 font-medium text-slate-900 hover:underline">
                        <span className="line-clamp-1">{p.name}</span>
                        {p.isFeatured && <Star className="h-3.5 w-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Featured" />}
                      </span>
                      <span className="block font-mono text-xs text-slate-500">{p.sku} · {p.brand}</span>
                    </span>
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{p.category.name}</Td>
                <Td className="whitespace-nowrap text-right tabular-nums">
                  {p.discountPrice ? (
                    <>
                      <span className="font-medium text-slate-900">{formatNaira(p.discountPrice)}</span>
                      <span className="block text-xs text-slate-400 line-through">{formatNaira(p.price)}</span>
                    </>
                  ) : (
                    formatNaira(p.price)
                  )}
                </Td>
                <Td className="whitespace-nowrap">
                  <StatusBadge status={p.stock.state} /> <span className="ml-1 text-xs tabular-nums text-slate-500">{p.stock.available} avail.</span>
                </Td>
                <Td className="text-right tabular-nums">{p.soldCount}</Td>
                <Td><StatusBadge status={p.status} /></Td>
                <Td className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Link href={`/admin/products/${p.id}`} className="rounded px-2 py-1 text-sm font-medium text-brand-700 hover:bg-brand-50">Edit</Link>
                    <ProductActions id={p.id} name={p.name} status={p.status} compact />
                  </div>
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}

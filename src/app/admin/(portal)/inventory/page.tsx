import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { formatDateTime, formatNaira } from "@/lib/format";
import { listInventory } from "@/server/inventory";
import { listCategories } from "@/server/catalog";
import { ButtonLink } from "@/components/ui/button";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { FilterBar, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { InventoryActions } from "@/components/admin/inventory-actions";
import { EmptyRow, QuickFilters, TableCard, Thumb, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage({ searchParams }: PageProps<"/admin/inventory">) {
  await requireStaff("inventory.write", "/admin/inventory");
  const q = await searchParams;
  const params = { q: sp(q.q), stock: sp(q.stock), categoryId: sp(q.categoryId), page: sp(q.page) };
  const stock = (["low", "out", "in"] as const).find((s) => s === params.stock);
  const [data, categories] = await Promise.all([
    listInventory({ q: params.q || undefined, stock, categoryId: params.categoryId || undefined, page: Math.max(1, Number(params.page) || 1), pageSize: 25 }),
    listCategories({ includeInactive: true }),
  ]);
  const s = data.summary;
  const cards: [string, string | number, string?][] = [
    ["Units on hand", s.totalUnits.toLocaleString("en-NG")],
    ["Reserved", s.reservedUnits.toLocaleString("en-NG"), "Held by unpaid orders"],
    ["Available", s.availableUnits.toLocaleString("en-NG")],
    ["Low stock", s.lowStock, "At or below threshold"],
    ["Out of stock", s.outOfStock],
    ["Stock value", formatNaira(s.stockValue), "On hand × selling price"],
  ];
  return (
    <>
      <PageHeader title="Inventory" description="Stock on hand, reservations and low-stock alerts." actions={<ButtonLink href="/admin/inventory/movements" variant="outline"><History className="h-4 w-4" /> Stock movements</ButtonLink>} />
      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6" data-testid="inventory-summary">
        {cards.map(([k, v, h]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-xs text-slate-500">{k}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{v}</p>
            {h && <p className="text-xs text-slate-400">{h}</p>}
          </div>
        ))}
      </div>
      <QuickFilters
        active={params.stock}
        items={[
          { value: "", label: "All" },
          { value: "in", label: "In stock" },
          { value: "low", label: "Low stock", count: s.lowStock },
          { value: "out", label: "Out of stock", count: s.outOfStock },
        ].map((i) => ({ ...i, href: hrefWith("/admin/inventory", { ...params, stock: i.value, page: undefined }) }))}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/inventory" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/inventory" keep={params.stock ? [["stock", params.stock]] : []}>
            <FilterSearch defaultValue={params.q} placeholder="Product, SKU or brand" />
            <FilterSelect name="categoryId" label="Category" defaultValue={params.categoryId} options={categories.map((c) => ({ value: c.id, label: c.name }))} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Product</Th><Th>Category</Th><Th className="text-right">On hand</Th><Th className="text-right">Reserved</Th><Th className="text-right">Available</Th><Th className="text-right">Alert at</Th><Th>State</Th><Th>Updated</Th><Th className="text-right">Actions</Th></tr>
          </thead>
          <tbody data-testid="inventory-table">
            {data.items.length === 0 && <EmptyRow colSpan={9} />}
            {data.items.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/products/${r.id}`} className="flex items-center gap-3">
                    <Thumb src={r.image} alt={r.name} size={36} />
                    <span className="min-w-0"><span className="line-clamp-1 font-medium text-slate-900 hover:underline">{r.name}</span><span className="font-mono text-xs text-slate-500">{r.sku}</span></span>
                  </Link>
                </Td>
                <Td className="whitespace-nowrap">{r.category}</Td>
                <Td className="text-right tabular-nums">{r.quantity}</Td>
                <Td className="text-right tabular-nums text-slate-500">{r.reserved}</Td>
                <Td className="text-right font-medium tabular-nums text-slate-900">{r.available}</Td>
                <Td className="text-right tabular-nums">{r.lowStockThreshold}</Td>
                <Td><StatusBadge status={r.stockState} /></Td>
                <Td className="whitespace-nowrap text-xs text-slate-500">{formatDateTime(r.updatedAt)}</Td>
                <Td>
                  <div className="flex items-center justify-end gap-1">
                    <InventoryActions row={r} />
                    <Link href={`/admin/inventory/movements?productId=${r.id}`} className="rounded p-1.5 text-slate-500 hover:bg-slate-100" aria-label={`Stock history for ${r.name}`}><History className="h-4 w-4" /></Link>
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

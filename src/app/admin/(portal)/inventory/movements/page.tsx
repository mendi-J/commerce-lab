import type { Metadata } from "next";
import Link from "next/link";
import type { InventoryMovementType } from "@prisma/client";
import { requireStaff } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { formatDateTime, titleCase } from "@/lib/format";
import { listMovements } from "@/server/inventory";
import { Badge, PageHeader, Table, Td, Th, type Tone } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { FilterBar, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, TableCard, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Stock movements" };

const TYPES: Record<InventoryMovementType, [string, Tone]> = {
  STOCK_IN: ["Stock in", "green"],
  STOCK_OUT: ["Stock out", "red"],
  ADJUSTMENT: ["Count adjustment", "blue"],
  RESERVATION: ["Reserved", "amber"],
  RELEASE: ["Released", "slate"],
  SALE: ["Sale", "violet"],
  RETURN: ["Return / restock", "green"],
};

export default async function MovementsPage({ searchParams }: PageProps<"/admin/inventory/movements">) {
  await requireStaff("inventory.write", "/admin/inventory/movements");
  const q = await searchParams;
  const params = { productId: sp(q.productId), type: sp(q.type), page: sp(q.page) };
  const type = (Object.keys(TYPES) as InventoryMovementType[]).find((t) => t === params.type);
  const [data, product] = await Promise.all([
    listMovements({ productId: params.productId || undefined, type, page: Math.max(1, Number(params.page) || 1), pageSize: 30 }),
    params.productId ? prisma.product.findUnique({ where: { id: params.productId }, select: { id: true, name: true, sku: true, inventory: true } }) : null,
  ]);
  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/admin/inventory" className="hover:underline">Inventory</Link>}
        title={product ? `Stock history: ${product.name}` : "Stock movements"}
        description={product ? `${product.sku} · ${product.inventory?.quantity ?? 0} on hand, ${product.inventory?.reserved ?? 0} reserved` : "Every change to on-hand and reserved stock, newest first."}
        actions={product ? <Link href={hrefWith("/admin/inventory/movements", { type: params.type })} className="text-sm text-brand-700 hover:underline">Show all products</Link> : undefined}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/inventory/movements" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/inventory/movements" keep={params.productId ? [["productId", params.productId]] : []}>
            <FilterSelect name="type" label="Movement type" defaultValue={params.type} options={Object.entries(TYPES).map(([k, [l]]) => ({ value: k, label: l }))} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>When</Th>{!product && <Th>Product</Th>}<Th>Type</Th><Th className="text-right">Change</Th><Th className="text-right">On hand after</Th><Th className="text-right">Reserved after</Th><Th>Reason</Th><Th>Reference</Th><Th>By</Th></tr>
          </thead>
          <tbody data-testid="movements-table">
            {data.items.length === 0 && <EmptyRow colSpan={product ? 8 : 9}>No stock movements match.</EmptyRow>}
            {data.items.map((m) => {
              const [label, tone] = TYPES[m.type];
              const reservation = m.type === "RESERVATION" || m.type === "RELEASE";
              return (
                <tr key={m.id}>
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(m.createdAt)}</Td>
                  {!product && (
                    <Td>
                      <Link href={hrefWith("/admin/inventory/movements", { productId: m.productId })} className="line-clamp-1 hover:underline">{m.product.name}</Link>
                      <span className="font-mono text-xs text-slate-500">{m.product.sku}</span>
                    </Td>
                  )}
                  <Td><Badge tone={tone}>{label}</Badge></Td>
                  <Td className={`text-right font-medium tabular-nums ${reservation ? "text-slate-500" : m.quantity > 0 ? "text-emerald-700" : m.quantity < 0 ? "text-red-700" : ""}`} >
                    {m.quantity > 0 ? "+" : ""}{m.quantity}{reservation && <span className="block text-[10px] font-normal">reserved</span>}
                  </Td>
                  <Td className="text-right tabular-nums">{m.quantityAfter}</Td>
                  <Td className="text-right tabular-nums">{m.reservedAfter}</Td>
                  <Td className="max-w-[240px] text-sm">{m.reason ?? "—"}</Td>
                  <Td className="font-mono text-xs">{m.reference?.startsWith("CL-") ? <Link href={`/admin/orders/${m.reference}`} className="text-brand-700 hover:underline">{m.reference}</Link> : (m.reference ?? "—")}</Td>
                  <Td className="whitespace-nowrap text-xs">{m.actor ? `${m.actor.firstName} ${m.actor.lastName}` : titleCase("system")}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}

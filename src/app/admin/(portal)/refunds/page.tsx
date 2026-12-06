import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/guards";
import { formatDateTime, formatNaira } from "@/lib/format";
import { listRefunds, REFUND_REASON_LABELS } from "@/server/refunds";
import { refundCounts } from "@/server/admin/queues";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { FilterBar, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, MethodLabel, QuickFilters, TableCard, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Refunds" };
const STATUSES = ["REQUESTED", "UNDER_REVIEW", "APPROVED", "PROCESSING", "COMPLETED", "REJECTED", "FAILED"];

export default async function RefundsPage({ searchParams }: PageProps<"/admin/refunds">) {
  await requireStaff("refunds.read", "/admin/refunds");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), reason: sp(q.reason), page: sp(q.page) };
  const [data, counts] = await Promise.all([listRefunds(Object.fromEntries(Object.entries(params).filter(([, v]) => v)), {}), refundCounts()]);
  const total = Object.values(counts.byStatus).reduce((a, s) => a + s.count, 0);
  return (
    <>
      <PageHeader title="Refunds" description={`${counts.open} refund request${counts.open === 1 ? "" : "s"} awaiting a decision`} />
      <QuickFilters
        active={params.status}
        testId="refund-status-tabs"
        items={[{ value: "", label: "All", count: total }, ...STATUSES.filter((s) => counts.byStatus[s]).map((s) => ({ value: s, label: statusLabel(s), count: counts.byStatus[s]?.count }))].map((i) => ({ ...i, href: hrefWith("/admin/refunds", { ...params, status: i.value, page: undefined }) }))}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/refunds" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/refunds" keep={params.status ? [["status", params.status]] : []}>
            <FilterSearch defaultValue={params.q} placeholder="Refund ref, order ref or customer email" />
            <FilterSelect name="reason" label="Reason" defaultValue={params.reason} options={Object.entries(REFUND_REASON_LABELS).map(([value, label]) => ({ value, label }))} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Refund</Th><Th>Customer</Th><Th>Order</Th><Th>Reason</Th><Th>Refund to</Th><Th>Status</Th><Th>Requested</Th><Th className="text-right">Amount</Th></tr>
          </thead>
          <tbody data-testid="refunds-table">
            {data.items.length === 0 && <EmptyRow colSpan={8} />}
            {data.items.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/refunds/${r.id}`} className="font-mono text-xs font-medium text-brand-700 hover:underline">{r.reference}</Link>
                  <span className="block text-xs text-slate-500">{r.orderItem ? r.orderItem.productName : "Whole order"}</span>
                </Td>
                <Td><Link href={`/admin/customers/${r.user.id}`} className="hover:underline">{r.user.firstName} {r.user.lastName}</Link></Td>
                <Td><Link href={`/admin/orders/${r.order.id}`} className="text-xs hover:underline">{r.order.reference}</Link></Td>
                <Td className="text-sm">{REFUND_REASON_LABELS[r.reason]}</Td>
                <Td className="text-sm"><MethodLabel method={r.payment.method} /></Td>
                <Td><StatusBadge status={r.status} /></Td>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(r.createdAt)}</Td>
                <Td className="text-right font-medium tabular-nums">{formatNaira(r.amount)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}

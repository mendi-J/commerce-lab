import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { formatDateTime, formatNaira, titleCase } from "@/lib/format";
import { expireStaleOrders, listOrders, ORDER_STATUS_LABELS } from "@/server/orders";
import { orderQueueCounts } from "@/server/admin/queues";
import { lagosMidnight } from "@/server/admin/date-range";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { FilterBar, FilterDate, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, QuickFilters, TableCard, Thumb, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Orders" };

const PAYMENT = ["UNPAID", "PENDING", "PAID", "FAILED", "PARTIALLY_REFUNDED", "REFUNDED"];

export default async function OrdersPage({ searchParams }: PageProps<"/admin/orders">) {
  await requireStaff("orders.read", "/admin/orders");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), paymentStatus: sp(q.paymentStatus), cancellationRequested: sp(q.cancellationRequested), from: sp(q.from), to: sp(q.to), page: sp(q.page) };
  await expireStaleOrders();
  const filter: Record<string, unknown> = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
  // Date inputs are Lagos calendar days; convert to instants (to is inclusive).
  if (params.from) filter.from = lagosMidnight(params.from);
  if (params.to) filter.to = new Date(lagosMidnight(params.to).getTime() + 86_399_999);
  const [data, counts] = await Promise.all([listOrders(filter, {}), orderQueueCounts()]);
  const quick = params.cancellationRequested ? "cancel" : params.status || "";
  return (
    <>
      <PageHeader title="Orders" description="Search, filter and fulfil customer orders." />
      <QuickFilters
        active={quick}
        items={[
          { value: "", label: "All orders", href: "/admin/orders" },
          { value: "CONFIRMED", label: "Ready to process", href: "/admin/orders?status=CONFIRMED" },
          { value: "PROCESSING", label: "Processing", href: "/admin/orders?status=PROCESSING" },
          { value: "READY_FOR_DISPATCH", label: "Ready for dispatch", href: "/admin/orders?status=READY_FOR_DISPATCH" },
          { value: "SHIPPED", label: "Shipped", href: "/admin/orders?status=SHIPPED" },
          { value: "AWAITING_PAYMENT", label: "Awaiting payment", href: "/admin/orders?status=AWAITING_PAYMENT", count: counts.awaitingPayment },
          { value: "cancel", label: "Cancellation requests", href: "/admin/orders?cancellationRequested=true", count: counts.cancellationRequests },
        ]}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/orders" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/orders" keep={params.cancellationRequested ? [["cancellationRequested", "true"]] : []}>
            <FilterSearch defaultValue={params.q} placeholder="Order ref, product, customer email or surname" />
            <FilterSelect name="status" label="Status" defaultValue={params.status} testId="orders-filter-status" options={Object.entries(ORDER_STATUS_LABELS).map(([value, label]) => ({ value, label }))} />
            <FilterSelect name="paymentStatus" label="Payment" defaultValue={params.paymentStatus} options={PAYMENT.map((p) => ({ value: p, label: titleCase(p) }))} />
            <FilterDate name="from" label="From" defaultValue={params.from} />
            <FilterDate name="to" label="To" defaultValue={params.to} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Order</Th><Th>Customer</Th><Th>Items</Th><Th>Placed</Th><Th>Delivery</Th><Th>Status</Th><Th>Payment</Th><Th className="text-right">Total</Th></tr>
          </thead>
          <tbody data-testid="orders-table">
            {data.items.length === 0 && <EmptyRow colSpan={8} />}
            {data.items.map((o) => (
              <tr key={o.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/orders/${o.id}`} className="whitespace-nowrap font-medium text-brand-700 hover:underline">{o.reference}</Link>
                  {o.cancellationRequestedAt && <span className="mt-0.5 flex items-center gap-1 text-xs font-medium text-amber-700"><AlertTriangle className="h-3 w-3" /> Cancellation requested</span>}
                </Td>
                <Td>
                  <Link href={`/admin/customers/${o.user.id}`} className="hover:underline">{o.user.firstName} {o.user.lastName}</Link>
                  <span className="block text-xs text-slate-500">{o.user.email}</span>
                </Td>
                <Td>
                  <div className="flex items-center gap-1">
                    {o.items.slice(0, 3).map((i, idx) => <Thumb key={idx} src={i.imageUrl} alt={i.productName} size={28} />)}
                    <span className="ml-1 text-xs text-slate-500">{o._count.items} item{o._count.items === 1 ? "" : "s"}</span>
                  </div>
                </Td>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(o.createdAt)}</Td>
                <Td className="text-xs">{titleCase(o.deliveryMethod)}</Td>
                <Td><StatusBadge status={o.status} /></Td>
                <Td><StatusBadge status={o.paymentStatus} /></Td>
                <Td className="text-right font-medium tabular-nums">{formatNaira(o.total)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}

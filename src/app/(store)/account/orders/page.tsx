import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Package, Search } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { formatDate, formatNaira } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProductImage } from "@/components/store/product-image";
import { expireStaleOrders, listOrders, ORDER_STATUS_LABELS } from "@/server/orders";

export const metadata: Metadata = { title: "My orders" };

const PAGE_SIZE = 10;

export default async function OrdersPage({ searchParams }: PageProps<"/account/orders">) {
  const user = await requireCustomer("/account/orders");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const status = typeof sp.status === "string" && sp.status in ORDER_STATUS_LABELS ? sp.status : "";
  const page = Math.max(1, Number(sp.page) || 1);
  await expireStaleOrders();
  const result = await listOrders({ q: q || undefined, status: status || undefined, page, pageSize: PAGE_SIZE }, { userId: user.id });
  const filtered = !!(q || status);

  return (
    <div>
      <PageHeader title="My orders" description="Track deliveries, pay for pending orders, request refunds and download receipts." />
      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" role="search" aria-label="Filter orders">
          <div className="relative min-w-[220px] flex-1">
            <label htmlFor="order-q" className="sr-only">
              Search orders
            </label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input id="order-q" name="q" defaultValue={q} placeholder="Search by order reference or product" className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30" data-testid="orders-search" />
          </div>
          <div>
            <label htmlFor="order-status" className="sr-only">
              Status
            </label>
            <select id="order-status" name="status" defaultValue={status} className="h-10 rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm shadow-sm" data-testid="orders-status-filter">
              <option value="">All statuses</option>
              {Object.entries(ORDER_STATUS_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </div>
          <Button type="submit" variant="outline">
            Apply
          </Button>
          {filtered && (
            <Link href="/account/orders" className="self-center text-sm text-brand-700 hover:underline">
              Clear
            </Link>
          )}
        </form>

        {result.items.length === 0 ? (
          <EmptyState
            icon={Package}
            title={filtered ? "No orders match your filters" : "You haven't placed any orders yet"}
            description={filtered ? "Try a different reference, product name or status." : "When you place an order, you'll be able to track it here."}
            action={filtered ? <ButtonLink href="/account/orders" variant="outline">Clear filters</ButtonLink> : <ButtonLink href="/products">Start shopping</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="orders-list">
            {result.items.map((o) => {
              const unpaid = o.status === "AWAITING_PAYMENT" || o.status === "PAYMENT_PENDING";
              return (
                <li key={o.id} data-testid="order-row">
                  <Link href={`/account/orders/${o.id}`} className="flex items-center gap-4 px-4 py-4 hover:bg-slate-50 sm:px-5">
                    <div className="hidden shrink-0 -space-x-3 sm:flex">
                      {o.items.slice(0, 3).map((i, idx) => (
                        <ProductImage key={idx} src={i.imageUrl} alt={i.productName} className="h-12 w-12 rounded-lg border-2 border-white bg-white shadow-sm" />
                      ))}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900">{o.reference}</span>
                        <StatusBadge status={o.status} />
                        {o.cancellationRequestedAt && o.status === "PROCESSING" && <Badge tone="amber">Cancellation requested</Badge>}
                      </div>
                      <p className="mt-0.5 truncate text-sm text-slate-600">
                        {o.items[0]?.productName}
                        {o._count.items > 1 && ` + ${o._count.items - 1} more`}
                      </p>
                      <p className="text-xs text-slate-500">
                        Placed {formatDate(o.createdAt)}
                        {unpaid && <span className="ml-2 font-medium text-amber-700">· Payment required</span>}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-semibold text-slate-900">{formatNaira(o.total)}</p>
                      <p className="text-xs text-slate-500">{o._count.items} item{o._count.items === 1 ? "" : "s"}</p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
        <div className="px-4 pb-4 sm:px-5">
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} basePath="/account/orders" params={{ q, status }} />
        </div>
      </Card>
    </div>
  );
}

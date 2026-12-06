import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, RotateCcw } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { formatDate, formatNaira } from "@/lib/format";
import { cn } from "@/lib/cn";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { listRefunds, REFUND_REASON_LABELS } from "@/server/refunds";

export const metadata: Metadata = { title: "Refunds" };

const STATUSES = ["REQUESTED", "UNDER_REVIEW", "APPROVED", "PROCESSING", "COMPLETED", "REJECTED", "FAILED"] as const;

export default async function RefundsPage({ searchParams }: PageProps<"/account/refunds">) {
  const user = await requireCustomer("/account/refunds");
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status) ?? "";
  const page = Math.max(1, Number(sp.page) || 1);
  const result = await listRefunds({ status: status || undefined, page, pageSize: 15 }, { userId: user.id });

  return (
    <div>
      <PageHeader title="Refunds" description="Track refund requests for your orders. Request a refund from the order's page." actions={<ButtonLink href="/account/orders" variant="outline">My orders</ButtonLink>} />
      <nav className="mb-4 flex flex-wrap gap-2" aria-label="Filter by status">
        {(["", ...STATUSES] as const).map((s) => (
          <Link key={s || "all"} href={s ? `/account/refunds?status=${s}` : "/account/refunds"} className={cn("rounded-full border px-3 py-1 text-sm", status === s ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")} aria-current={status === s ? "page" : undefined}>
            {s ? statusLabel(s) : "All"}
          </Link>
        ))}
      </nav>
      <Card>
        {result.items.length === 0 ? (
          <EmptyState
            icon={RotateCcw}
            title={status ? `No ${statusLabel(status).toLowerCase()} refunds` : "No refund requests"}
            description="If something's wrong with a delivered order, open the order and choose “Request refund”."
            action={<ButtonLink href="/account/orders" variant="outline">Go to my orders</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="refunds-list">
            {result.items.map((r) => (
              <li key={r.id}>
                <Link href={`/account/refunds/${r.id}`} className="flex items-center gap-4 px-5 py-4 hover:bg-slate-50" data-testid="refund-row">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">{r.reference}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-0.5 truncate text-sm text-slate-600">
                      {REFUND_REASON_LABELS[r.reason]} · Order {r.order.reference}
                      {r.orderItem ? ` · ${r.orderItem.productName}` : ""}
                    </p>
                    <p className="text-xs text-slate-500">Requested {formatDate(r.createdAt)}</p>
                  </div>
                  <p className="text-sm font-semibold text-slate-900">{formatNaira(r.amount)}</p>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        <div className="px-5 pb-4">
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} basePath="/account/refunds" params={{ status }} />
        </div>
      </Card>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { formatDateTime, formatNaira } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Card, CardHeader } from "@/components/ui/misc";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { ProductImage } from "@/components/store/product-image";
import { METHOD_LABELS } from "@/components/checkout/types";
import { Timeline, type TimelineEntry } from "@/components/orders/timeline";
import { getRefund, REFUND_REASON_LABELS } from "@/server/refunds";

export const metadata: Metadata = { title: "Refund" };

const FLOW = ["REQUESTED", "UNDER_REVIEW", "APPROVED", "PROCESSING", "COMPLETED"] as const;

async function load(id: string, userId: string) {
  try {
    return await getRefund(id, { userId });
  } catch (err) {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  }
}

export default async function RefundPage({ params }: PageProps<"/account/refunds/[id]">) {
  const { id } = await params;
  const user = await requireCustomer(`/account/refunds/${id}`);
  const r = await load(id, user.id);
  const reached = new Map(r.events.map((e) => [e.status, e]));
  const closed = r.status === "REJECTED" || r.status === "FAILED";

  const progress: TimelineEntry[] = closed
    ? r.events.map((e) => ({ key: e.id, title: statusLabel(e.status), at: e.createdAt, note: e.note, tone: e.status === "REJECTED" || e.status === "FAILED" ? "error" : "done" }))
    : FLOW.map((s, i) => {
        const e = reached.get(s);
        const idx = FLOW.indexOf(r.status as (typeof FLOW)[number]);
        return { key: s, title: statusLabel(s), at: e?.createdAt, note: e?.note, tone: i <= idx ? "done" : i === idx + 1 ? "current" : "upcoming" };
      });
  const destination = r.payment.method === "WALLET" ? "your CommerceLab wallet" : `your original ${METHOD_LABELS[r.payment.method].toLowerCase()} payment`;

  return (
    <div className="space-y-6">
      <div>
        <Link href="/account/refunds" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> All refunds
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-slate-900">{r.reference}</h1>
            <div className="mt-2 flex items-center gap-2" data-testid="refund-status" data-status={r.status}>
              <StatusBadge status={r.status} />
              <span className="text-sm text-slate-500">{formatNaira(r.amount)}</span>
            </div>
          </div>
          <ButtonLink href={`/account/support/new?orderId=${r.order.id}`} variant="outline">
            Contact support
          </ButtonLink>
        </div>
      </div>

      {r.status === "COMPLETED" && (
        <Alert tone="success" title="Refund completed">
          {formatNaira(r.amount)} was returned to {destination} on {formatDateTime(r.completedAt)}.
        </Alert>
      )}
      {r.status === "REJECTED" && (
        <Alert tone="error" title="Refund request declined">
          {r.events.find((e) => e.status === "REJECTED")?.note ?? "Your request didn't meet our refund policy."} If you think this is a mistake, contact support.
        </Alert>
      )}
      {r.status === "FAILED" && <Alert tone="error" title="Refund failed">{r.failureReason ?? "The payment processor couldn't complete this refund. Our team has been notified."}</Alert>}
      {["REQUESTED", "UNDER_REVIEW"].includes(r.status) && (
        <Alert tone="info" title="We're reviewing your request">
          Most refund requests are reviewed within 2 business days. Approved refunds go back to {destination}.
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Progress" />
          <div className="px-5 py-4">
            <Timeline entries={progress} testId="refund-timeline" />
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Request details" />
            <dl className="divide-y divide-slate-100 text-sm">
              {(
                [
                  ["Amount", formatNaira(r.amount)],
                  ["Reason", REFUND_REASON_LABELS[r.reason]],
                  ["Requested", formatDateTime(r.createdAt)],
                  ["Refund to", r.payment.method === "WALLET" ? "Wallet" : `Original ${METHOD_LABELS[r.payment.method].toLowerCase()}`],
                  ["Payment", r.payment.reference],
                ] as const
              ).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-5 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right text-slate-800">
                    {k === "Payment" ? (
                      <Link href={`/account/transactions/${v}`} className="font-mono text-xs text-brand-700 hover:underline">
                        {v}
                      </Link>
                    ) : (
                      v
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            {r.description && <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">“{r.description}”</p>}
          </Card>
          <Card className="p-5 text-sm">
            <h2 className="font-semibold text-slate-900">{r.orderItem ? "Item" : "Order"}</h2>
            {r.orderItem && (
              <div className="mt-2 flex items-center gap-3">
                <ProductImage src={r.orderItem.imageUrl} alt={r.orderItem.productName} className="h-12 w-12 shrink-0 rounded-md border border-slate-200 bg-white" />
                <div>
                  <p className="text-slate-800">{r.orderItem.productName}</p>
                  <p className="text-xs text-slate-500">
                    {r.quantity ?? r.orderItem.quantity} × {formatNaira(r.orderItem.unitPrice)}
                  </p>
                </div>
              </div>
            )}
            <div className="mt-3 flex items-center justify-between gap-2">
              <Link href={`/account/orders/${r.order.id}`} className="font-mono text-brand-700 hover:underline">
                {r.order.reference}
              </Link>
              <StatusBadge status={r.order.status} />
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}

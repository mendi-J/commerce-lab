import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { AppError } from "@/lib/errors";
import { formatDateTime, formatNaira, titleCase } from "@/lib/format";
import { getRefund, REFUND_REASON_LABELS } from "@/server/refunds";
import { Alert, Card, CardHeader, PageHeader } from "@/components/ui/misc";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/admin/action-button";
import { DL, MethodLabel, Thumb, Timeline } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Refund" };

export default async function RefundDetail({ params }: PageProps<"/admin/refunds/[id]">) {
  const { id } = await params;
  const staff = await requireStaff("refunds.read", `/admin/refunds/${id}`);
  const r = await getRefund(id, {}).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const canWrite = can(staff.role, "refunds.write");
  const path = `/api/v1/admin/refunds/${r.id}/review`;
  const destination = r.payment.method === "WALLET" ? "the customer's CommerceLab wallet" : `the original ${r.payment.method === "CARD" ? "card" : r.payment.method === "USSD" ? "bank account (USSD)" : "bank account"} (simulated)`;

  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/admin/refunds" className="hover:underline">Refunds</Link>}
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono text-xl">{r.reference}</span> <StatusBadge status={r.status} /></span>}
        description={`${formatNaira(r.amount)} · ${REFUND_REASON_LABELS[r.reason]} · requested ${formatDateTime(r.createdAt)}`}
        actions={
          canWrite ? (
            <>
              {r.status === "REQUESTED" && <ActionButton label="Mark under review" path={path} body={{ decision: "UNDER_REVIEW" }} success="Refund moved to review" testId="refund-review" note={{ name: "note", label: "Internal note (optional)" }} confirm={{ title: "Start reviewing this refund?", description: "The customer can see that their request is being reviewed.", confirmLabel: "Mark under review" }} />}
              {["REQUESTED", "UNDER_REVIEW"].includes(r.status) && <ActionButton label="Reject" variant="danger" path={path} body={{ decision: "REJECT" }} success="Refund rejected" testId="refund-reject" confirm={{ title: "Reject this refund?", description: "The customer is notified with your reason.", confirmLabel: "Reject refund", tone: "danger" }} note={{ name: "note", label: "Reason shown to the customer", required: true, placeholder: "e.g. The item was returned used and outside the 14-day window." }} />}
              {["REQUESTED", "UNDER_REVIEW", "FAILED"].includes(r.status) && <ActionButton label={r.status === "FAILED" ? "Retry refund" : "Approve refund"} variant="primary" path={path} body={{ decision: "APPROVE" }} success="Refund approved and processed" testId="refund-approve" confirm={{ title: `Approve ${formatNaira(r.amount)} refund?`, description: `The refund is processed immediately to ${destination}.`, confirmLabel: "Approve and refund" }} note={{ name: "note", label: "Note (optional)" }} />}
            </>
          ) : undefined
        }
      />
      {r.failureReason && <Alert tone="error" className="mb-6" title="Refund failed">{r.failureReason}</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Request" />
            <div className="space-y-4 p-5">
              {r.orderItem ? (
                <div className="flex items-center gap-3 rounded-lg border border-slate-200 p-3">
                  <Thumb src={r.orderItem.imageUrl} alt={r.orderItem.productName} size={48} />
                  <div className="text-sm">
                    <p className="font-medium text-slate-900">{r.orderItem.productName}</p>
                    <p className="text-slate-500">{r.quantity ?? r.orderItem.quantity} × {formatNaira(r.orderItem.unitPrice)}</p>
                  </div>
                </div>
              ) : (
                <p className="text-sm text-slate-600">Refund for the whole order.</p>
              )}
              <DL items={[["Reason", REFUND_REASON_LABELS[r.reason]], ["Amount", formatNaira(r.amount)], ["Customer's explanation", r.description || "—"], ["Refund destination", destination]]} />
            </div>
          </Card>
          <Card>
            <CardHeader title="Workflow" />
            <div className="p-5">
              <Timeline
                items={[...r.events].reverse().map((e) => ({
                  id: e.id,
                  title: statusLabel(e.status),
                  at: e.createdAt,
                  body: e.note,
                  meta: e.actor ? `${e.actor.firstName} ${e.actor.lastName} (${titleCase(e.actor.role.name)})` : "System",
                  tone: e.status === "COMPLETED" ? "good" : e.status === "REJECTED" || e.status === "FAILED" ? "bad" : "default",
                }))}
              />
            </div>
          </Card>
          {r.adminNotes && (
            <Card>
              <CardHeader title="Staff notes" description="Internal, not shown to the customer" />
              <pre className="whitespace-pre-wrap px-5 py-4 font-sans text-sm text-slate-700">{r.adminNotes}</pre>
            </Card>
          )}
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Customer" />
            <div className="p-5"><DL cols={1} items={[["Name", <Link key="n" href={`/admin/customers/${r.user.id}`} className="text-brand-700 hover:underline">{r.user.firstName} {r.user.lastName}</Link>], ["Email", r.user.email]]} /></div>
          </Card>
          <Card>
            <CardHeader title="Order & payment" />
            <div className="p-5">
              <DL
                cols={1}
                items={[
                  ["Order", <Link key="o" href={`/admin/orders/${r.order.id}`} className="text-brand-700 hover:underline">{r.order.reference}</Link>],
                  ["Order status", <span key="s" className="flex gap-1.5"><StatusBadge status={r.order.status} /><StatusBadge status={r.order.paymentStatus} /></span>],
                  ["Order total", formatNaira(r.order.total)],
                  ["Payment", can(staff.role, "payments.read") ? <Link key="p" href={`/admin/transactions/${r.payment.reference}`} className="font-mono text-xs text-brand-700 hover:underline">{r.payment.reference}</Link> : r.payment.reference],
                  ["Method", <MethodLabel key="m" method={r.payment.method} />],
                  ["Already refunded on payment", formatNaira(r.payment.refundedAmount)],
                  ["Reviewed", r.reviewedBy ? `${r.reviewedBy.firstName} ${r.reviewedBy.lastName}, ${formatDateTime(r.reviewedAt)}` : "—"],
                  ["Completed", r.completedAt ? formatDateTime(r.completedAt) : "—"],
                ]}
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

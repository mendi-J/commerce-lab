import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Truck } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { AppError } from "@/lib/errors";
import { formatDateTime, formatNaira, titleCase } from "@/lib/format";
import { adminTransitionsFor, getOrder } from "@/server/orders";
import { REFUND_REASON_LABELS } from "@/server/refunds";
import { auditTrail } from "@/server/admin/queues";
import { Alert, Card, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/admin/action-button";
import { OrderStatusForm } from "@/components/admin/order-status-form";
import { DL, MethodLabel, Thumb, Timeline, cardSummary } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Order" };

export default async function OrderDetail({ params }: PageProps<"/admin/orders/[id]">) {
  const { id } = await params;
  const staff = await requireStaff("orders.read", `/admin/orders/${id}`);
  const o = await getOrder(id, {}).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const canWrite = can(staff.role, "orders.write");
  const allowed = adminTransitionsFor(o);
  const canCancel = allowed.includes("CANCELLED");
  const paid = o.paymentStatus === "PAID";
  const addr = o.shippingAddress as Record<string, string | null>;
  const audit = can(staff.role, "audit.read") ? await auditTrail("Order", o.id, 15) : [];
  const refunded = o.refunds.filter((r) => r.status === "COMPLETED").reduce((s, r) => s + r.amount, 0);

  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/admin/orders" className="hover:underline">Orders</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{o.reference} <StatusBadge status={o.status} /> <StatusBadge status={o.paymentStatus} /></span>}
        description={`Placed ${formatDateTime(o.createdAt)} · ${titleCase(o.deliveryMethod)} delivery`}
        actions={
          <>
            <a href={`/api/v1/orders/${o.id}/receipt`} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-800 hover:bg-slate-50" data-testid="order-receipt">
              <Download className="h-4 w-4" /> Receipt
            </a>
            {canWrite && canCancel && (
              <ActionButton
                label="Cancel order"
                variant="danger"
                path={`/api/v1/admin/orders/${o.id}/cancel`}
                success="Order cancelled"
                testId="order-cancel"
                confirm={{
                  title: `Cancel ${o.reference}?`,
                  description: paid ? `This order is paid. Cancelling refunds ${formatNaira(o.total)} to the customer's original payment method and returns the items to stock.` : "The order hasn't been paid. Cancelling releases the reserved stock.",
                  confirmLabel: paid ? "Cancel and refund" : "Cancel order",
                  tone: "danger",
                }}
                note={{ name: "reason", label: "Reason", required: true, placeholder: "e.g. Item damaged in warehouse, customer called to cancel" }}
              />
            )}
          </>
        }
      />

      {o.cancellationRequestedAt && o.status !== "CANCELLED" && (
        <Alert
          tone="warning"
          className="mb-6"
          title={`Customer requested cancellation ${formatDateTime(o.cancellationRequestedAt)}`}
          action={
            canWrite ? (
              <div className="flex shrink-0 flex-wrap gap-2">
                <ActionButton label="Approve" variant="danger" path={`/api/v1/admin/orders/${o.id}/cancellation-decision`} body={{ approve: true }} success="Cancellation approved" testId="order-cancellation-approve" confirm={{ title: "Approve cancellation?", description: paid ? `The order is cancelled and ${formatNaira(o.total)} refunded automatically.` : "The order is cancelled and stock released.", confirmLabel: "Approve", tone: "danger" }} note={{ name: "note", label: "Note to customer (optional)" }} />
                <ActionButton label="Decline" path={`/api/v1/admin/orders/${o.id}/cancellation-decision`} body={{ approve: false }} success="Cancellation declined" testId="order-cancellation-reject" confirm={{ title: "Decline cancellation?", description: "The order continues through fulfilment and the customer is notified." }} note={{ name: "note", label: "Explain to the customer", placeholder: "e.g. Your order has already been packed and will ship today." }} />
              </div>
            ) : undefined
          }
        >
          Reason: “{o.cancellationRequestReason}”
        </Alert>
      )}
      {o.status === "CANCELLED" && <Alert tone="info" className="mb-6" title={`Cancelled ${formatDateTime(o.cancelledAt)}`}>{o.cancellationReason}</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Items" description={`${o.items.length} line${o.items.length === 1 ? "" : "s"}`} />
            <Table>
              <thead><tr><Th>Product</Th><Th className="text-right">Unit price</Th><Th className="text-right">Qty</Th><Th className="text-right">Total</Th></tr></thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <Td>
                      <div className="flex items-center gap-3">
                        <Thumb src={i.imageUrl} alt={i.productName} />
                        <div>
                          <Link href={`/admin/products/${i.productId}`} className="font-medium text-slate-900 hover:underline">{i.productName}</Link>
                          <p className="font-mono text-xs text-slate-500">{i.sku}{i.refundedQuantity > 0 && <span className="ml-2 font-sans text-amber-700">{i.refundedQuantity} refunded</span>}</p>
                        </div>
                      </div>
                    </Td>
                    <Td className="text-right tabular-nums">{formatNaira(i.unitPrice)}</Td>
                    <Td className="text-right tabular-nums">{i.quantity}</Td>
                    <Td className="text-right tabular-nums">{formatNaira(i.lineTotal)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <dl className="space-y-1.5 border-t border-slate-100 px-5 py-4 text-sm">
              <div className="flex justify-between"><dt className="text-slate-500">Subtotal</dt><dd className="tabular-nums">{formatNaira(o.subtotal)}</dd></div>
              {o.discountAmount > 0 && <div className="flex justify-between"><dt className="text-slate-500">Discount {o.discountCode && <span className="font-mono">({o.discountCode})</span>}</dt><dd className="tabular-nums text-emerald-700">−{formatNaira(o.discountAmount)}</dd></div>}
              <div className="flex justify-between"><dt className="text-slate-500">Delivery</dt><dd className="tabular-nums">{o.deliveryFee ? formatNaira(o.deliveryFee) : "Free"}</dd></div>
              <div className="flex justify-between"><dt className="text-slate-500">VAT</dt><dd className="tabular-nums">{formatNaira(o.tax)}</dd></div>
              <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-semibold"><dt>Total</dt><dd className="tabular-nums">{formatNaira(o.total)}</dd></div>
              {refunded > 0 && <div className="flex justify-between text-amber-700"><dt>Refunded</dt><dd className="tabular-nums">−{formatNaira(refunded)}</dd></div>}
            </dl>
          </Card>

          <Card>
            <CardHeader title="Payments" description="Every attempt for this order, newest first" />
            <Table>
              <thead><tr><Th>Reference</Th><Th>Method</Th><Th>Status</Th><Th>Date</Th><Th className="text-right">Amount</Th></tr></thead>
              <tbody>
                {o.payments.length === 0 && <tr><Td colSpan={5} className="py-6 text-center text-slate-500">No payment attempts yet.</Td></tr>}
                {o.payments.map((p) => (
                  <tr key={p.id}>
                    <Td>
                      {can(staff.role, "payments.read") ? <Link href={`/admin/transactions/${p.reference}`} className="font-mono text-xs text-brand-700 hover:underline">{p.reference}</Link> : <span className="font-mono text-xs">{p.reference}</span>}
                      {p.retryOfId && <span className="ml-1 text-xs text-slate-500">(retry)</span>}
                      {p.failureReason && <p className="text-xs text-red-700">{p.failureReason}</p>}
                    </Td>
                    <Td><MethodLabel method={p.method} />{cardSummary(p.metadata) && <span className="block text-xs text-slate-500">{cardSummary(p.metadata)}</span>}</Td>
                    <Td><StatusBadge status={p.status} /></Td>
                    <Td className="whitespace-nowrap text-xs">{formatDateTime(p.completedAt ?? p.createdAt)}</Td>
                    <Td className="text-right tabular-nums">{formatNaira(p.amount)}{p.refundedAmount > 0 && <span className="block text-xs text-amber-700">−{formatNaira(p.refundedAmount)} refunded</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>

          {o.refunds.length > 0 && (
            <Card>
              <CardHeader title="Refunds" />
              <ul className="divide-y divide-slate-100">
                {o.refunds.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/refunds/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                      <span>
                        <span className="font-medium text-slate-900">{formatNaira(r.amount)} · {REFUND_REASON_LABELS[r.reason]}</span>
                        <span className="block text-xs text-slate-500">{r.reference}{r.orderItem ? ` · ${r.orderItem.productName}` : " · whole order"} · {formatDateTime(r.createdAt)}</span>
                      </span>
                      <StatusBadge status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card>
            <CardHeader title="Status history" />
            <div className="p-5">
              <Timeline
                items={[...o.history].reverse().map((h) => ({
                  id: h.id,
                  title: statusLabel(h.status),
                  at: h.createdAt,
                  body: h.note,
                  meta: h.actor ? `${h.actor.firstName} ${h.actor.lastName} (${titleCase(h.actor.role.name)})` : "System",
                  tone: h.status === "CANCELLED" ? "bad" : h.status === "DELIVERED" ? "good" : "default",
                }))}
              />
            </div>
          </Card>

          {audit.length > 0 && (
            <Card>
              <CardHeader title="Audit trail" action={<Link href={`/admin/audit-logs?q=${o.id}`} className="text-sm text-brand-700 hover:underline">Open in audit log</Link>} />
              <div className="p-5">
                <Timeline items={audit.map((a) => ({ id: a.id, title: <span className="font-mono text-xs">{a.action}</span>, at: a.createdAt, meta: a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : a.actorRole ?? "System", tone: a.result === "FAILURE" ? "bad" : "default" }))} />
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {canWrite && o.status !== "CANCELLED" && (
            <Card>
              <CardHeader title="Fulfilment" />
              <div className="p-5">
                <OrderStatusForm orderId={o.id} allowed={allowed} deliveryMethod={o.deliveryMethod} courier={o.courier} trackingNumber={o.trackingNumber} />
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Customer" />
            <div className="p-5">
              <DL
                cols={1}
                items={[
                  ["Name", <Link key="n" href={`/admin/customers/${o.user.id}`} className="text-brand-700 hover:underline">{o.user.firstName} {o.user.lastName}</Link>],
                  ["Email", o.user.email],
                  ["Phone", o.user.phone ?? "—"],
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title={addr.type === "PICKUP" ? "Pickup" : "Delivery address"} />
            <div className="space-y-3 p-5 text-sm text-slate-700">
              {addr.type === "PICKUP" ? (
                <p>{addr.location}</p>
              ) : (
                <address className="not-italic">
                  <p className="font-medium text-slate-900">{addr.recipientName}</p>
                  <p>{addr.street}</p>
                  <p>{addr.city}, {addr.state}</p>
                  <p className="text-slate-500">{addr.phone}</p>
                </address>
              )}
              {(o.courier || o.trackingNumber || o.estimatedDelivery) && (
                <div className="rounded-lg bg-slate-50 p-3 text-xs">
                  <p className="flex items-center gap-1.5 font-medium text-slate-900"><Truck className="h-4 w-4" /> Shipment</p>
                  {o.courier && <p className="mt-1">Courier: {o.courier}</p>}
                  {o.trackingNumber && <p>Tracking: <span className="font-mono">{o.trackingNumber}</span></p>}
                  {o.estimatedDelivery && <p>Estimated: {formatDateTime(o.estimatedDelivery)}</p>}
                  {o.deliveredAt && <p>Delivered: {formatDateTime(o.deliveredAt)}</p>}
                </div>
              )}
              {o.customerNote && <p className="rounded-lg border border-slate-200 p-3 text-xs"><span className="font-medium">Customer note:</span> {o.customerNote}</p>}
            </div>
          </Card>
          {o.paymentExpiresAt && ["AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(o.status) && (
            <Alert tone="info">Payment window closes {formatDateTime(o.paymentExpiresAt)}. Unpaid orders are cancelled automatically.</Alert>
          )}
        </div>
      </div>
    </>
  );
}

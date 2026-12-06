import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Clock, MapPin, PenLine, Store, Truck } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { getSetting } from "@/lib/settings";
import { formatDate, formatDateTime, formatNaira } from "@/lib/format";
import { Alert, Badge, Card, CardHeader } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProductImage } from "@/components/store/product-image";
import { TotalsBreakdown } from "@/components/checkout/totals";
import { DELIVERY_LABELS, paymentMethodDetail, type PaymentMetadata } from "@/components/checkout/types";
import { Timeline, type TimelineEntry } from "@/components/orders/timeline";
import { OrderActions, type OrderCapabilities } from "@/components/orders/order-actions";
import { customerOrder, toClient } from "@/server/customer-views";
import { ORDER_STATUS_LABELS } from "@/server/orders";
import { REFUND_REASON_LABELS } from "@/server/refunds";

export async function generateMetadata({ params }: PageProps<"/account/orders/[id]">): Promise<Metadata> {
  return { title: `Order ${(await params).id}` };
}

/** Server-side clock check (pages render per request). */
const olderThanDays = (d: Date, days: number) => Date.now() - d.getTime() > days * 86400_000;

const OPEN_REFUND = ["REQUESTED", "UNDER_REVIEW", "APPROVED", "PROCESSING"];

export default async function OrderDetailPage({ params }: PageProps<"/account/orders/[id]">) {
  const { id } = await params;
  const user = await requireCustomer(`/account/orders/${id}`);
  const [order, commerce] = await Promise.all([customerOrder(user.id, id), getSetting("commerce")]);
  const addr = order.shippingAddress as Record<string, string | null>;
  const pickup = order.deliveryMethod === "PICKUP";
  const unpaid = order.status === "AWAITING_PAYMENT" || order.status === "PAYMENT_PENDING";
  const paidLike = ["PAID", "PARTIALLY_REFUNDED"].includes(order.paymentStatus);
  const openRefund = order.refunds.find((r) => OPEN_REFUND.includes(r.status));
  const deliveredTooLongAgo = order.status === "DELIVERED" && order.deliveredAt && olderThanDays(order.deliveredAt, commerce.refundWindowDays);
  const reviewed = new Set(order.reviews.map((r) => r.productId));
  const activePayment = order.payments.find((p) => ["PENDING", "PROCESSING"].includes(p.status));

  const can: OrderCapabilities = {
    pay: unpaid,
    cancel: commerce.cancellableStatuses.includes(order.status) && order.status !== "PROCESSING",
    requestCancellation: order.status === "PROCESSING" && !order.cancellationRequestedAt,
    refund: paidLike && !openRefund && ["SHIPPED", "OUT_FOR_DELIVERY", "DELIVERED"].includes(order.status) && !deliveredTooLongAgo,
    receipt: order.paymentStatus !== "UNPAID" && order.paymentStatus !== "FAILED",
  };

  const tracking = order.tracking;
  const trackingEntries: TimelineEntry[] = tracking.steps.map((s) => ({
    key: s.key,
    title: s.label,
    at: s.at,
    tone: s.current && s.key !== "DELIVERED" ? "current" : s.done ? "done" : "upcoming",
  }));
  const historyEntries: TimelineEntry[] = [...order.history].reverse().map((h) => ({
    key: h.id,
    title: ORDER_STATUS_LABELS[h.status],
    at: h.createdAt,
    note: h.note,
    tone: h.status === "CANCELLED" ? "error" : "done",
  }));

  return (
    <div className="space-y-6">
      <div>
        <Link href="/account/orders" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> All orders
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight text-slate-900">
              Order <span className="font-mono">{order.reference}</span>
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
              <span data-testid="order-status" data-status={order.status}>
                <StatusBadge status={order.status} />
              </span>
              <span data-testid="order-payment-status">
                <StatusBadge status={order.paymentStatus} />
              </span>
              <span>Placed {formatDateTime(order.createdAt)}</span>
            </div>
          </div>
          <OrderActions
            order={toClient({
              id: order.id,
              reference: order.reference,
              status: order.status,
              paymentStatus: order.paymentStatus,
              total: order.total,
              cancellationRequestedAt: order.cancellationRequestedAt,
              items: order.items.map((i) => ({ id: i.id, productName: i.productName, quantity: i.quantity, refundedQuantity: i.refundedQuantity, unitPrice: i.unitPrice })),
            })}
            can={can}
          />
        </div>
      </div>

      {unpaid && (
        <Alert tone="warning" title={activePayment ? "Waiting for payment confirmation" : order.paymentStatus === "FAILED" ? "Your last payment failed" : "Payment required"}>
          {activePayment
            ? `We're confirming ${activePayment.reference}. This page shows the result once the bank responds.`
            : `Complete payment by ${formatDateTime(order.paymentExpiresAt)} or the order will be cancelled automatically and the items released.`}
        </Alert>
      )}
      {order.status === "PROCESSING" && order.cancellationRequestedAt && (
        <Alert tone="info" title="Cancellation requested">
          You asked to cancel this order on {formatDateTime(order.cancellationRequestedAt)}{order.cancellationRequestReason ? ` (“${order.cancellationRequestReason}”)` : ""}. Our team will review it shortly.
        </Alert>
      )}
      {order.status === "CANCELLED" && (
        <Alert tone="info" title="This order was cancelled">
          {order.cancellationReason ?? "Cancelled"} · {formatDateTime(order.cancelledAt)}
          {order.refunds.some((r) => r.status === "COMPLETED") && " · Your payment has been refunded."}
        </Alert>
      )}
      {openRefund && (
        <Alert tone="info" title={`Refund ${openRefund.reference} is ${openRefund.status.toLowerCase().replace("_", " ")}`}>
          <Link href={`/account/refunds/${openRefund.id}`} className="font-medium underline">
            Track your refund
          </Link>
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="min-w-0 space-y-6">
          <Card>
            <CardHeader title="Items" description={`${order.items.reduce((s, i) => s + i.quantity, 0)} item(s)`} />
            <ul className="divide-y divide-slate-100">
              {order.items.map((i) => {
                const canReview = order.status === "DELIVERED" && !reviewed.has(i.productId) && i.product.status === "ACTIVE";
                return (
                  <li key={i.id} className="flex gap-4 px-5 py-4" data-testid="order-item">
                    <ProductImage src={i.imageUrl} alt={i.productName} className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 bg-white" />
                    <div className="min-w-0 flex-1">
                      <Link href={`/products/${i.product.slug}`} className="font-medium text-slate-900 hover:underline">
                        {i.productName}
                      </Link>
                      <p className="text-xs text-slate-500">SKU {i.sku}</p>
                      <p className="mt-1 text-sm text-slate-600">
                        {i.quantity} × {formatNaira(i.unitPrice)}
                        {i.refundedQuantity > 0 && <Badge tone="amber" className="ml-2">{i.refundedQuantity} refunded</Badge>}
                      </p>
                      <div className="mt-1 flex gap-3">
                        {canReview && (
                          <Link href={`/products/${i.product.slug}#reviews`} className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline" data-testid="write-review">
                            <PenLine className="h-3.5 w-3.5" /> Write a review
                          </Link>
                        )}
                        {reviewed.has(i.productId) && <span className="text-xs text-slate-500">You reviewed this item</span>}
                      </div>
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{formatNaira(i.lineTotal)}</p>
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-slate-100 px-5 py-4">
              <TotalsBreakdown totals={{ subtotal: order.subtotal, discount: order.discountAmount, deliveryFee: order.deliveryFee, tax: order.tax, total: order.total }} discountCode={order.discountCode} deliveryLabel={DELIVERY_LABELS[order.deliveryMethod]} />
            </div>
          </Card>

          {!["CANCELLED", "AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(order.status) && (
            <Card>
              <CardHeader
                title={pickup ? "Pickup progress" : "Delivery tracking"}
                description={
                  tracking.trackingNumber ? (
                    <span>
                      {tracking.courier ?? "Courier"} · tracking <span className="font-mono text-slate-700" data-testid="tracking-number">{tracking.trackingNumber}</span>
                    </span>
                  ) : pickup ? (
                    "We'll notify you when your order is ready to collect."
                  ) : (
                    "Tracking details appear once your order ships."
                  )
                }
              />
              <div className="px-5 py-4">
                {order.status !== "DELIVERED" && order.estimatedDelivery && (
                  <p className="mb-4 flex items-center gap-2 text-sm text-slate-700">
                    <Clock className="h-4 w-4 text-brand-600" /> {pickup ? "Ready by" : "Estimated delivery"} <strong>{formatDate(order.estimatedDelivery, { weekday: "long", day: "numeric", month: "long" })}</strong>
                  </p>
                )}
                <Timeline entries={trackingEntries} testId="tracking-timeline" />
              </div>
            </Card>
          )}

          <Card>
            <CardHeader title="Order history" />
            <div className="px-5 py-4">
              <Timeline entries={historyEntries} testId="order-history" />
            </div>
          </Card>
        </div>

        <div className="space-y-6">
          <Card className="p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              {pickup ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />} {DELIVERY_LABELS[order.deliveryMethod]}
            </h2>
            <div className="mt-2 flex gap-2 text-sm text-slate-600">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
              {pickup ? (
                <p>{addr.location}</p>
              ) : (
                <p>
                  <span className="font-medium text-slate-800">{addr.recipientName}</span>
                  <br />
                  {addr.street}
                  <br />
                  {addr.city}, {addr.state}
                  <br />
                  {addr.phone}
                </p>
              )}
            </div>
            {order.customerNote && <p className="mt-3 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">Note: {order.customerNote}</p>}
          </Card>

          <Card>
            <CardHeader title="Payments" description={order.payments.length > 1 ? `${order.payments.length} attempts` : undefined} />
            {order.payments.length === 0 ? (
              <p className="px-5 py-4 text-sm text-slate-500">No payment attempts yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100" data-testid="order-payments">
                {order.payments.map((p) => (
                  <li key={p.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/account/transactions/${p.reference}`} className="font-mono text-xs text-brand-700 hover:underline">
                        {p.reference}
                      </Link>
                      <StatusBadge status={p.status} />
                    </div>
                    <p className="mt-0.5 text-slate-600">
                      {paymentMethodDetail({ method: p.method, metadata: p.metadata as PaymentMetadata })} · {formatNaira(p.amount)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {formatDateTime(p.createdAt)}
                      {p.retryOfId && " · retry"}
                    </p>
                    {p.failureReason && ["FAILED", "CANCELLED"].includes(p.status) && <p className="mt-0.5 text-xs text-red-600">{p.failureReason}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {order.refunds.length > 0 && (
            <Card>
              <CardHeader title="Refunds" />
              <ul className="divide-y divide-slate-100" data-testid="order-refunds">
                {order.refunds.map((r) => (
                  <li key={r.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/account/refunds/${r.id}`} className="font-mono text-xs text-brand-700 hover:underline">
                        {r.reference}
                      </Link>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-0.5 text-slate-600">
                      {formatNaira(r.amount)} · {REFUND_REASON_LABELS[r.reason]}
                      {r.orderItem ? ` · ${r.orderItem.productName}` : ""}
                    </p>
                    <p className="text-xs text-slate-500">{formatDateTime(r.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <p className="px-1 text-xs text-slate-500">
            Questions about this order? <Link href={`/account/support/new?orderId=${order.id}`} className="text-brand-700 hover:underline">Contact support</Link>.
          </p>
        </div>
      </div>
    </div>
  );
}

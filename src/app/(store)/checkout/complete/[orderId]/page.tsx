import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CheckCircle2, Download, MapPin, Package, Store, Truck } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { formatDate, formatDateTime, formatNaira } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { ProductImage } from "@/components/store/product-image";
import { CheckoutSteps } from "@/components/checkout/steps";
import { TotalsBreakdown } from "@/components/checkout/totals";
import { ClearCheckoutDraft } from "@/components/checkout/clear-draft";
import { DELIVERY_LABELS, paymentMethodDetail, type PaymentMetadata } from "@/components/checkout/types";
import { customerOrder } from "@/server/customer-views";

export const metadata: Metadata = { title: "Order confirmed" };

export default async function CompletePage({ params }: PageProps<"/checkout/complete/[orderId]">) {
  const { orderId } = await params;
  const user = await requireCustomer(`/checkout/complete/${orderId}`);
  const order = await customerOrder(user.id, orderId);
  if (!["PAID", "PARTIALLY_REFUNDED", "REFUNDED"].includes(order.paymentStatus)) redirect(`/checkout/pay/${order.id}`);
  const paid = order.payments.find((p) => p.status === "SUCCESSFUL" || p.status === "REFUNDED");
  const addr = order.shippingAddress as Record<string, string | null>;
  const pickup = order.deliveryMethod === "PICKUP";

  return (
    <div className="container-page py-8">
      <ClearCheckoutDraft />
      <CheckoutSteps current="done" />
      <div className="mx-auto mt-8 max-w-3xl">
        <div className="text-center">
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" aria-hidden />
          <h1 className="mt-3 text-2xl font-semibold tracking-tight text-slate-900" data-testid="order-confirmed">
            Thank you, your order is confirmed!
          </h1>
          <p className="mt-2 text-sm text-slate-600">
            We&apos;ve sent a confirmation to <span className="font-medium">{order.user.email}</span>.
          </p>
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-slate-100 px-4 py-1.5 text-sm">
            Order reference <span className="font-mono font-semibold text-slate-900" data-testid="order-reference">{order.reference}</span>
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <Card className="p-4">
            <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
              {pickup ? <Store className="h-4 w-4" /> : <Truck className="h-4 w-4" />} {DELIVERY_LABELS[order.deliveryMethod]}
            </p>
            <p className="mt-2 text-sm font-medium text-slate-900">{pickup ? "Ready for pickup by" : "Estimated delivery"}</p>
            <p className="text-sm text-slate-600">{formatDate(order.estimatedDelivery, { weekday: "short", day: "numeric", month: "short" })}</p>
          </Card>
          <Card className="p-4">
            <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
              <MapPin className="h-4 w-4" /> {pickup ? "Pickup location" : "Delivering to"}
            </p>
            <p className="mt-2 text-sm text-slate-700">{pickup ? addr.location : [addr.recipientName, addr.street, `${addr.city}, ${addr.state}`].filter(Boolean).join(", ")}</p>
          </Card>
          <Card className="p-4">
            <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
              <Package className="h-4 w-4" /> Payment
            </p>
            {paid ? (
              <>
                <p className="mt-2 text-sm font-medium text-slate-900">{paymentMethodDetail({ method: paid.method, metadata: paid.metadata as PaymentMetadata })}</p>
                <Link href={`/account/transactions/${paid.reference}`} className="font-mono text-xs text-brand-700 hover:underline" data-testid="payment-reference">
                  {paid.reference}
                </Link>
                <p className="text-xs text-slate-500">{formatDateTime(paid.completedAt)}</p>
              </>
            ) : (
              <StatusBadge status={order.paymentStatus} />
            )}
          </Card>
        </div>

        <Card className="mt-6 p-5">
          <h2 className="text-base font-semibold text-slate-900">Items</h2>
          <ul className="mt-3 divide-y divide-slate-100">
            {order.items.map((i) => (
              <li key={i.id} className="flex items-center gap-3 py-3">
                <ProductImage src={i.imageUrl} alt={i.productName} className="h-14 w-14 shrink-0 rounded-md border border-slate-200 bg-white" />
                <div className="min-w-0 flex-1">
                  <Link href={`/products/${i.product.slug}`} className="text-sm font-medium text-slate-900 hover:underline">
                    {i.productName}
                  </Link>
                  <p className="text-xs text-slate-500">
                    {i.quantity} × {formatNaira(i.unitPrice)}
                  </p>
                </div>
                <span className="text-sm font-medium">{formatNaira(i.lineTotal)}</span>
              </li>
            ))}
          </ul>
          <TotalsBreakdown
            className="mt-3 border-t border-slate-100 pt-4"
            totals={{ subtotal: order.subtotal, discount: order.discountAmount, deliveryFee: order.deliveryFee, tax: order.tax, total: order.total }}
            discountCode={order.discountCode}
            deliveryLabel={DELIVERY_LABELS[order.deliveryMethod]}
          />
        </Card>

        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <ButtonLink href={`/account/orders/${order.id}`} data-testid="view-order">
            Track your order
          </ButtonLink>
          <a href={`/api/v1/orders/${order.id}/receipt`} className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium text-slate-800 hover:bg-slate-50" data-testid="download-receipt">
            <Download className="h-4 w-4" /> Download receipt
          </a>
          <ButtonLink href="/products" variant="ghost">
            Continue shopping
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}

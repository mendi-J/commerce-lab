"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Clock, ShieldCheck } from "lucide-react";
import { Alert, Card } from "@/components/ui/misc";
import { ProductImage } from "@/components/store/product-image";
import { formatNaira } from "@/lib/client";
import { PaymentFlow } from "@/components/checkout/payment-flow";
import { TotalsBreakdown } from "@/components/checkout/totals";
import { formatCountdown, useCountdown } from "@/components/checkout/hooks";
import { DELIVERY_LABELS, type DeliveryMethod, type Payment, type PaymentMethod } from "@/components/checkout/types";
import { CheckoutSteps } from "@/components/checkout/steps";

type PayOrder = {
  id: string;
  reference: string;
  status: string;
  total: number;
  subtotal: number;
  discountAmount: number;
  discountCode: string | null;
  deliveryFee: number;
  tax: number;
  deliveryMethod: DeliveryMethod;
  paymentExpiresAt: string | null;
  items: { id: string; productName: string; imageUrl: string | null; quantity: number; lineTotal: number }[];
  attempts: number;
};

export function PayClient({ order, initialPayment, initialMethod, walletBalance, lastFailure }: { order: PayOrder; initialPayment: Payment | null; initialMethod: PaymentMethod | null; walletBalance: number; lastFailure: string | null }) {
  const router = useRouter();
  const remaining = useCountdown(order.paymentExpiresAt);
  const lastStatus = useRef(initialPayment?.status ?? null);
  const [active, setActive] = useState(!!initialPayment);

  const onSuccess = useCallback(() => {
    router.push(`/checkout/complete/${order.id}`);
  }, [router, order.id]);

  const onChange = useCallback(
    (p: Payment | null) => {
      setActive(!!p && ["INITIATED", "PENDING", "PROCESSING"].includes(p.status));
      // Re-read the order only when something meaningful happened (not on every poll).
      if (!p || p.status !== lastStatus.current) {
        lastStatus.current = p?.status ?? null;
        if (!p) router.refresh();
      }
    },
    [router],
  );

  // A pending transfer keeps the order open past the window; the server decides when it actually expires.
  const expired = remaining === 0 && !active;

  return (
    <div className="container-page py-8">
      <CheckoutSteps current="pay" />
      <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Pay for your order</h1>
              <p className="mt-1 text-sm text-slate-500">
                Order <span className="font-mono text-slate-700">{order.reference}</span> · {formatNaira(order.total)}
              </p>
            </div>
            {remaining !== null && remaining > 0 && (
              <p className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm ${remaining < 300 ? "bg-amber-50 text-amber-800" : "bg-slate-100 text-slate-700"}`} data-testid="payment-countdown">
                <Clock className="h-4 w-4" /> Complete payment in <strong className="tabular-nums">{formatCountdown(remaining)}</strong>
              </p>
            )}
          </div>
          {lastFailure && (
            <Alert tone="warning" title="Your last payment attempt didn't go through">
              {lastFailure} You can try again below; you won&apos;t be charged twice.
            </Alert>
          )}
          <Card className="p-5">
            <PaymentFlow
              target={{ kind: "order", orderId: order.id }}
              amount={order.total}
              methods={["CARD", "BANK_TRANSFER", "USSD", "WALLET"]}
              initialMethod={initialMethod}
              initialPayment={initialPayment}
              walletBalance={walletBalance}
              disabled={expired}
              onSuccess={onSuccess}
              onChange={onChange}
            />
          </Card>
          <p className="flex items-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="h-4 w-4 text-brand-600" /> Sandbox payments: no real money moves. Card details are never stored.
          </p>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="p-5">
            <h2 className="text-base font-semibold text-slate-900">Order summary</h2>
            <ul className="mt-4 space-y-3">
              {order.items.map((i) => (
                <li key={i.id} className="flex items-center gap-3">
                  <ProductImage src={i.imageUrl} alt={i.productName} className="h-12 w-12 shrink-0 rounded-md border border-slate-200 bg-white" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-slate-800">{i.productName}</p>
                    <p className="text-xs text-slate-500">Qty {i.quantity}</p>
                  </div>
                  <span className="text-sm font-medium">{formatNaira(i.lineTotal)}</span>
                </li>
              ))}
            </ul>
            <TotalsBreakdown
              className="mt-4 border-t border-slate-100 pt-4"
              totals={{ subtotal: order.subtotal, discount: order.discountAmount, deliveryFee: order.deliveryFee, tax: order.tax, total: order.total }}
              discountCode={order.discountCode}
              deliveryLabel={DELIVERY_LABELS[order.deliveryMethod]}
            />
            <p className="mt-4 text-xs text-slate-500">
              Changed your mind? <Link href={`/account/orders/${order.id}`} className="text-brand-700 hover:underline">View or cancel this order</Link>.
            </p>
          </Card>
        </aside>
      </div>
    </div>
  );
}

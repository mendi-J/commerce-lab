import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireCustomer } from "@/lib/auth/guards";
import { Alert } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { activeOrderPayment, customerOrder, toClient, walletBalance } from "@/server/customer-views";
import type { Payment } from "@/components/checkout/types";
import { PayClient } from "./pay-client";

export const metadata: Metadata = { title: "Payment" };

const METHODS = ["CARD", "BANK_TRANSFER", "USSD", "WALLET"] as const;

export default async function PayPage({ params, searchParams }: PageProps<"/checkout/pay/[orderId]">) {
  const { orderId } = await params;
  const sp = await searchParams;
  const user = await requireCustomer(`/checkout/pay/${orderId}`);
  const order = await customerOrder(user.id, orderId);
  if (["PAID", "PARTIALLY_REFUNDED", "REFUNDED"].includes(order.paymentStatus)) redirect(`/checkout/complete/${order.id}`);

  if (!["AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(order.status)) {
    return (
      <div className="container-page max-w-2xl py-12">
        <h1 className="text-2xl font-semibold tracking-tight">Order {order.reference}</h1>
        <Alert tone="warning" title="This order can no longer be paid" className="mt-6">
          {order.status === "CANCELLED"
            ? `It was cancelled${order.cancellationReason ? ` (${order.cancellationReason.toLowerCase()})` : ""}. Any reserved items were released and no money was taken.`
            : "Its payment window has closed."}
        </Alert>
        <div className="mt-6 flex flex-wrap gap-3">
          <ButtonLink href="/cart">Back to cart</ButtonLink>
          <ButtonLink href={`/account/orders/${order.id}`} variant="outline">
            View order
          </ButtonLink>
          <Link href="/products" className="self-center text-sm text-brand-700 hover:underline">
            Continue shopping
          </Link>
        </div>
      </div>
    );
  }

  const [active, balance] = await Promise.all([activeOrderPayment(order.id), walletBalance(user.id)]);
  const lastFailed = order.payments.find((p) => p.status === "FAILED");
  const m = typeof sp.method === "string" ? sp.method : undefined;
  const initialMethod = METHODS.find((x) => x === m) ?? null;

  return (
    <PayClient
      order={toClient({
        id: order.id,
        reference: order.reference,
        status: order.status,
        total: order.total,
        subtotal: order.subtotal,
        discountAmount: order.discountAmount,
        discountCode: order.discountCode,
        deliveryFee: order.deliveryFee,
        tax: order.tax,
        deliveryMethod: order.deliveryMethod,
        paymentExpiresAt: order.paymentExpiresAt,
        items: order.items.map((i) => ({ id: i.id, productName: i.productName, imageUrl: i.imageUrl, quantity: i.quantity, lineTotal: i.lineTotal })),
        attempts: order.payments.length,
      })}
      initialPayment={active ? (toClient(active) as unknown as Payment) : null}
      initialMethod={initialMethod}
      walletBalance={balance}
      lastFailure={!active && lastFailed ? lastFailed.failureReason : null}
    />
  );
}

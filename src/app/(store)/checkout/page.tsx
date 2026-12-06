import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth/guards";
import { getSetting } from "@/lib/settings";
import { prisma } from "@/lib/db";
import { listAddresses, NIGERIAN_STATES } from "@/server/account";
import { toClient, walletBalance } from "@/server/customer-views";
import { CheckoutSteps } from "@/components/checkout/steps";
import type { Address, DeliveryOption } from "@/components/checkout/types";
import { CheckoutFlow } from "./checkout-flow";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage() {
  const user = await requireCustomer("/checkout");
  const [addresses, delivery, balance, profile] = await Promise.all([
    listAddresses(user.id),
    getSetting("delivery"),
    walletBalance(user.id),
    prisma.user.findUnique({ where: { id: user.id }, select: { phone: true } }),
  ]);
  const options: DeliveryOption[] = (["STANDARD", "EXPRESS", "PICKUP"] as const).filter((k) => delivery[k].enabled).map((k) => ({ method: k, ...delivery[k] }));
  return (
    <div className="container-page py-8">
      <CheckoutSteps current="details" />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">Checkout</h1>
      <CheckoutFlow
        addresses={toClient(addresses) as Address[]}
        deliveryOptions={options}
        freeDeliveryThreshold={delivery.freeDeliveryThreshold}
        states={[...NIGERIAN_STATES]}
        walletBalance={balance}
        defaultRecipient={{ recipientName: `${user.firstName} ${user.lastName}`, phone: profile?.phone ?? "" }}
      />
    </div>
  );
}

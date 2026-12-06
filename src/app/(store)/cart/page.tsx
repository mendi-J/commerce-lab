import type { Metadata } from "next";
import { getCurrentUser } from "@/lib/auth/session";
import { isStaff } from "@/lib/auth/rbac";
import { restoredCartItems } from "@/server/customer-views";
import { CheckoutSteps } from "@/components/checkout/steps";
import { CartClient } from "./cart-client";

export const metadata: Metadata = { title: "Your cart" };

export default async function CartPage() {
  const user = await getCurrentUser();
  const restored = user && !isStaff(user.role) ? await restoredCartItems(user.id, user.sessionId) : 0;
  return (
    <div className="container-page py-8">
      <CheckoutSteps current="cart" />
      <h1 className="mt-6 text-2xl font-semibold tracking-tight text-slate-900">Shopping cart</h1>
      <CartClient signedIn={!!user} isStaff={!!user && isStaff(user.role)} firstName={user?.firstName ?? null} restored={restored} />
    </div>
  );
}

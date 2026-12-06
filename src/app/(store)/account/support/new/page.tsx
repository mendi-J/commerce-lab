import type { Metadata } from "next";
import Link from "next/link";
import { requireCustomer } from "@/lib/auth/guards";
import { ticketLinkOptions } from "@/server/account-views";
import { Card, PageHeader } from "@/components/ui/misc";
import { NewTicketForm } from "@/components/support/ticket-form";

export const metadata: Metadata = { title: "New support ticket · CommerceLab" };

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function NewTicketPage({ searchParams }: PageProps<"/account/support/new">) {
  const user = await requireCustomer("/account/support/new");
  const sp = await searchParams;
  const { orders, payments } = await ticketLinkOptions(user.id);
  return (
    <div className="max-w-3xl">
      <PageHeader
        title="New support ticket"
        description="Tell us what went wrong. Linking the order or transaction helps us resolve it faster."
        breadcrumb={
          <Link href="/account/support" className="hover:text-slate-700">
            ← Support
          </Link>
        }
      />
      <Card className="p-5 sm:p-6">
        <NewTicketForm
          orders={orders.map((o) => ({ ...o, createdAt: o.createdAt.toISOString() }))}
          payments={payments.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() }))}
          initialOrderId={str(sp.orderId) ?? str(sp.order)}
          initialPayment={str(sp.payment)}
          initialCategory={str(sp.category)}
        />
      </Card>
    </div>
  );
}

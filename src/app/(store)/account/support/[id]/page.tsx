import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireCustomer } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { getTicket, TICKET_CATEGORY_LABELS } from "@/server/support";
import { ticketReopenAllowed } from "@/server/account-views";
import { PageHeader } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { TicketThread, type TicketView } from "@/components/support/ticket-thread";

export const metadata: Metadata = { title: "Support ticket · CommerceLab" };

export default async function TicketPage({ params }: PageProps<"/account/support/[id]">) {
  const { id } = await params;
  const user = await requireCustomer(`/account/support/${id}`);
  const t = await getTicket({ id: user.id, role: user.role }, id).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const view: TicketView = JSON.parse(
    JSON.stringify({
      id: t.id,
      reference: t.reference,
      subject: t.subject,
      category: t.category,
      categoryLabel: TICKET_CATEGORY_LABELS[t.category],
      status: t.status,
      priority: t.priority,
      createdAt: t.createdAt,
      resolvedAt: t.resolvedAt,
      closedAt: t.closedAt,
      updatedAt: t.updatedAt,
      satisfactionRating: t.satisfactionRating,
      satisfactionComment: t.satisfactionComment,
      assignedAgent: t.assignedAgent ? { firstName: t.assignedAgent.firstName, lastName: t.assignedAgent.lastName } : null,
      order: t.order ? { id: t.order.id, reference: t.order.reference, status: t.order.status, total: t.order.total } : null,
      payment: t.payment ? { reference: t.payment.reference, method: t.payment.method, status: t.payment.status, amount: t.payment.amount } : null,
      messages: t.messages.map((m) => ({ id: m.id, kind: m.kind, body: m.body, createdAt: m.createdAt, author: m.author, attachments: m.attachments })),
    }),
  );
  return (
    <div>
      <PageHeader
        breadcrumb={
          <Link href="/account/support" className="hover:text-slate-700">
            ← Support
          </Link>
        }
        title={<span data-testid="ticket-subject-heading">{t.subject}</span>}
        description={`${t.reference} · ${TICKET_CATEGORY_LABELS[t.category]}`}
        actions={<span data-testid="ticket-status"><StatusBadge status={t.status} /></span>}
      />
      <TicketThread ticket={view} userId={user.id} canReopen={ticketReopenAllowed(t)} />
    </div>
  );
}

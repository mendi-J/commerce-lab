import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Lock, Paperclip } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { AppError } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { formatDate, formatDateTime, formatNaira, timeAgo } from "@/lib/format";
import { Card, CardHeader, Stars } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { ReplyComposer } from "@/components/support-desk/reply-composer";
import { TicketActions } from "@/components/support-desk/ticket-actions";
import { getTicket, listAgents, TICKET_CATEGORY_LABELS } from "@/server/support";

export const metadata: Metadata = { title: "Ticket" };

async function load(actor: { id: string; role: string }, id: string) {
  try {
    return await getTicket(actor, id);
  } catch (err) {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  }
}

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.ceil(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function TicketPage({ params }: PageProps<"/admin/support/[id]">) {
  const { id } = await params;
  const user = await requireStaff("support.read", `/admin/support/${id}`);
  const [t, agents] = await Promise.all([load({ id: user.id, role: user.role }, id), listAgents()]);
  const ctx = t.customerContext;
  const canWrite = can(user.role, "support.write");
  const canSeeOrders = can(user.role, "orders.read");
  const canSeePayments = can(user.role, "payments.read");
  const canSeeCustomer = can(user.role, "customers.read");

  return (
    <div data-testid="support-ticket" data-ticket-status={t.status}>
      <Link href="/admin/support" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Support desk
      </Link>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="font-mono text-sm text-slate-500">{t.reference}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{t.subject}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-slate-500">
            <StatusBadge status={t.status} />
            <StatusBadge status={t.priority} />
            <span>{TICKET_CATEGORY_LABELS[t.category]}</span>
            <span aria-hidden>·</span>
            <span>Opened {formatDateTime(t.createdAt)}</span>
            {t.reopenCount > 0 && (
              <>
                <span aria-hidden>·</span>
                <span>Reopened {t.reopenCount}×</span>
              </>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="min-w-0 space-y-4">
          <ol className="space-y-3" aria-label="Conversation" data-testid="support-thread">
            {t.messages.map((m) => {
              if (m.kind === "SYSTEM") {
                return (
                  <li key={m.id} className="flex items-center gap-3 px-2 text-xs text-slate-500" data-kind="SYSTEM">
                    <span className="h-px flex-1 bg-slate-200" aria-hidden />
                    <span>
                      {m.body}
                      {m.author ? ` by ${m.author.firstName} ${m.author.lastName}` : ""} · {timeAgo(m.createdAt)}
                    </span>
                    <span className="h-px flex-1 bg-slate-200" aria-hidden />
                  </li>
                );
              }
              const staff = m.author && m.author.role.name !== "CUSTOMER";
              const note = m.kind === "INTERNAL_NOTE";
              return (
                <li
                  key={m.id}
                  data-kind={m.kind}
                  className={cn(
                    "rounded-xl border p-4 shadow-sm",
                    note ? "border-amber-300 bg-amber-50" : staff ? "ml-6 border-brand-200 bg-brand-50/60" : "mr-6 border-slate-200 bg-white",
                  )}
                >
                  <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-medium text-slate-900">{m.author ? `${m.author.firstName} ${m.author.lastName}` : "Deleted user"}</span>
                    <span className="text-xs text-slate-500">{staff ? (m.author!.role.name === "ADMIN" ? "Admin" : "Support agent") : "Customer"}</span>
                    {note && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-200/70 px-2 py-0.5 text-xs font-medium text-amber-900">
                        <Lock className="h-3 w-3" aria-hidden /> Internal note · not visible to customer
                      </span>
                    )}
                    <time className="ml-auto text-xs text-slate-500" dateTime={new Date(m.createdAt).toISOString()} title={formatDateTime(m.createdAt)}>
                      {timeAgo(m.createdAt)}
                    </time>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800">{m.body}</p>
                  {m.attachments.length > 0 && (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {m.attachments.map((a) => (
                        <li key={a.id}>
                          <a href={`/api/v1/support/attachments/${a.id}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700 hover:border-brand-300 hover:text-brand-700">
                            <Paperclip className="h-3 w-3" aria-hidden />
                            {a.fileName} <span className="text-slate-400">({kb(a.size)})</span>
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>

          {t.satisfactionRating != null && (
            <Card className="p-4" data-testid="support-rating">
              <p className="text-sm font-medium text-slate-900">Customer rating</p>
              <div className="mt-1 flex items-center gap-2">
                <Stars value={t.satisfactionRating} size="md" />
                <span className="text-sm text-slate-600">{t.satisfactionRating} / 5</span>
              </div>
              {t.satisfactionComment && <p className="mt-2 text-sm italic text-slate-600">“{t.satisfactionComment}”</p>}
            </Card>
          )}

          <ReplyComposer key={t.status} ticketId={t.id} ticketStatus={t.status} canWrite={canWrite} />
        </div>

        <aside className="space-y-4">
          <Card>
            <CardHeader title="Ticket" />
            <div className="p-4">
              <TicketActions ticket={{ id: t.id, status: t.status, priority: t.priority, assignedAgentId: t.assignedAgentId, resolutionNote: t.resolutionNote }} agents={agents} me={user.id} canWrite={canWrite} canAssign={can(user.role, "support.assign")} />
              <dl className="mt-4 space-y-1.5 border-t border-slate-100 pt-4 text-sm">
                <Row label="Last activity">{timeAgo(t.lastActivityAt)}</Row>
                {t.escalatedAt && <Row label="Escalated">{formatDateTime(t.escalatedAt)}</Row>}
                {t.resolvedAt && <Row label="Resolved">{formatDateTime(t.resolvedAt)}</Row>}
                {t.closedAt && <Row label="Closed">{formatDateTime(t.closedAt)}</Row>}
              </dl>
              {t.resolutionNote && (
                <div className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
                  <p className="text-xs font-medium uppercase tracking-wide text-emerald-700">Resolution</p>
                  <p className="mt-1 whitespace-pre-wrap">{t.resolutionNote}</p>
                </div>
              )}
            </div>
          </Card>

          <Card data-testid="support-customer">
            <CardHeader title="Customer" />
            <dl className="space-y-1.5 p-4 text-sm">
              <p className="font-medium text-slate-900">
                {canSeeCustomer ? (
                  <Link href={`/admin/customers/${t.user.id}`} className="hover:text-brand-700 hover:underline">
                    {t.user.firstName} {t.user.lastName}
                  </Link>
                ) : (
                  `${t.user.firstName} ${t.user.lastName}`
                )}
              </p>
              <Row label="Email">{t.user.email}</Row>
              <Row label="Phone">{t.user.phone ?? "—"}</Row>
              <Row label="Customer since">{formatDate(t.user.createdAt)}</Row>
              <Row label="Account">
                <StatusBadge status={t.user.status} />
              </Row>
              {ctx && <Row label="Other tickets">{ctx.otherTickets}</Row>}
            </dl>
          </Card>

          {(t.order || t.payment) && (
            <Card data-testid="support-linked">
              <CardHeader title="Linked to this ticket" />
              <div className="space-y-3 p-4 text-sm">
                {t.order && (
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-500">Order</p>
                    <EntityLink href={canSeeOrders ? `/admin/orders/${t.order.id}` : null}>{t.order.reference}</EntityLink>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={t.order.status} />
                      <StatusBadge status={t.order.paymentStatus} />
                      <span className="text-slate-600">{formatNaira(t.order.total)}</span>
                    </div>
                  </div>
                )}
                {t.payment && (
                  <div>
                    <p className="text-xs uppercase tracking-wide text-slate-500">Transaction</p>
                    <EntityLink href={canSeePayments ? `/admin/transactions/${t.payment.reference}` : null}>{t.payment.reference}</EntityLink>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <StatusBadge status={t.payment.status} />
                      <span className="text-slate-600">
                        {t.payment.method.replace("_", " ").toLowerCase()} · {formatNaira(t.payment.amount)}
                      </span>
                    </div>
                    {t.payment.failureReason && <p className="mt-1 text-xs text-red-700">{t.payment.failureReason}</p>}
                  </div>
                )}
              </div>
            </Card>
          )}

          {ctx && (
            <Card data-testid="support-context">
              <CardHeader title="Recent activity" description="No card or credential data is ever shown." />
              <div className="space-y-4 p-4 text-sm">
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Orders</h3>
                  {ctx.orders.length === 0 ? (
                    <p className="text-slate-500">No orders yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {ctx.orders.map((o) => (
                        <li key={o.id} className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <EntityLink href={canSeeOrders ? `/admin/orders/${o.id}` : null} mono>
                              {o.reference}
                            </EntityLink>
                            <span className="block text-xs text-slate-500">
                              {formatDate(o.createdAt)} · {formatNaira(o.total)}
                            </span>
                          </span>
                          <StatusBadge status={o.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
                <section>
                  <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Transactions</h3>
                  {ctx.payments.length === 0 ? (
                    <p className="text-slate-500">No transactions yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {ctx.payments.map((p) => (
                        <li key={p.id} className="flex items-center justify-between gap-2">
                          <span className="min-w-0">
                            <EntityLink href={canSeePayments ? `/admin/transactions/${p.reference}` : null} mono>
                              {p.reference}
                            </EntityLink>
                            <span className="block text-xs text-slate-500">
                              {p.method.replace("_", " ").toLowerCase()} · {formatNaira(p.amount)}
                              {p.failureReason ? ` · ${p.failureReason}` : ""}
                            </span>
                          </span>
                          <StatusBadge status={p.status} />
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>
            </Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="min-w-0 truncate text-right text-slate-800">{children}</dd>
    </div>
  );
}

function EntityLink({ href, children, mono }: { href: string | null; children: React.ReactNode; mono?: boolean }) {
  const cls = cn("truncate text-sm font-medium", mono && "font-mono text-xs");
  return href ? (
    <Link href={href} className={cn(cls, "text-brand-700 hover:underline")}>
      {children}
    </Link>
  ) : (
    <span className={cn(cls, "text-slate-800")}>{children}</span>
  );
}

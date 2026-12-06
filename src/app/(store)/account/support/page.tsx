import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, LifeBuoy, MessageSquare, Plus } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { cn } from "@/lib/cn";
import { formatDate, timeAgo } from "@/lib/format";
import { listTickets, TICKET_CATEGORY_LABELS } from "@/server/support";
import { ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata: Metadata = { title: "Support · CommerceLab" };

const TABS = [
  { key: "", label: "All" },
  { key: "active", label: "Active" },
  { key: "AWAITING_CUSTOMER", label: "Awaiting you" },
  { key: "RESOLVED", label: "Resolved" },
  { key: "CLOSED", label: "Closed" },
] as const;

export default async function SupportPage({ searchParams }: PageProps<"/account/support">) {
  const user = await requireCustomer("/account/support");
  const sp = await searchParams;
  const status = TABS.some((t) => t.key === sp.status) ? (sp.status as string) : "";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const { items, total, pageSize, statusCounts } = await listTickets({ id: user.id, role: user.role }, { status: status || undefined, page, pageSize: 10 });
  const counts: Record<string, number> = {
    "": Object.values(statusCounts).reduce((a, b) => a + b, 0),
    active: ["OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED"].reduce((s, k) => s + (statusCounts[k] ?? 0), 0),
    AWAITING_CUSTOMER: statusCounts.AWAITING_CUSTOMER ?? 0,
    RESOLVED: statusCounts.RESOLVED ?? 0,
    CLOSED: statusCounts.CLOSED ?? 0,
  };
  return (
    <div>
      <PageHeader
        title="Support"
        description="Get help with orders, payments, deliveries and your account."
        actions={
          <ButtonLink href="/account/support/new" data-testid="ticket-new">
            <Plus className="h-4 w-4" /> New ticket
          </ButtonLink>
        }
      />
      <nav aria-label="Filter tickets" className="-mx-4 mb-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
        <ul className="flex gap-1 border-b border-slate-200">
          {TABS.map((t) => (
            <li key={t.key}>
              <Link
                href={t.key ? `/account/support?status=${t.key}` : "/account/support"}
                aria-current={status === t.key ? "page" : undefined}
                data-testid={`ticket-tab-${t.key || "all"}`}
                className={cn("-mb-px flex items-center gap-1.5 whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium", status === t.key ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}
              >
                {t.label}
                <span className={cn("rounded-full px-1.5 text-xs", status === t.key ? "bg-brand-100 text-brand-800" : "bg-slate-100 text-slate-600")}>{counts[t.key]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      <Card>
        {items.length === 0 ? (
          <EmptyState
            icon={LifeBuoy}
            title={status ? "No tickets here" : "No support tickets yet"}
            description={status ? "Try another filter." : "If something isn't right with an order, payment or delivery, we're here to help."}
            action={<ButtonLink href="/account/support/new">Create a ticket</ButtonLink>}
          />
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="ticket-list">
            {items.map((t) => (
              <li key={t.id}>
                <Link href={`/account/support/${t.id}`} className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-slate-50" data-testid="ticket-row">
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-slate-900">{t.subject}</span>
                      <StatusBadge status={t.status} />
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {t.reference} · {TICKET_CATEGORY_LABELS[t.category]} · Opened {formatDate(t.createdAt)}
                    </p>
                  </div>
                  <span className="flex items-center gap-1 text-xs text-slate-500">
                    <MessageSquare className="h-3.5 w-3.5" /> {t._count.messages}
                  </span>
                  <span className="w-20 text-right text-xs text-slate-500">{timeAgo(t.updatedAt)}</span>
                  <ChevronRight className="h-4 w-4 text-slate-400" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Pagination page={page} pageSize={pageSize} total={total} basePath="/account/support" params={{ status: status || undefined }} />
    </div>
  );
}

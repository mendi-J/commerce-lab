import type { Metadata } from "next";
import Link from "next/link";
import { Inbox, Search } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { cn } from "@/lib/cn";
import { timeAgo } from "@/lib/format";
import { Alert, Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { Pagination } from "@/components/ui/pagination";
import { buttonClass } from "@/components/ui/button";
import { listAgents, listTickets, TICKET_CATEGORY_LABELS, TICKET_STATUS_LABELS } from "@/server/support";

export const metadata: Metadata = { title: "Support desk" };

const ASSIGNEE_TABS = [
  { value: "me", label: "Assigned to me" },
  { value: "unassigned", label: "Unassigned" },
  { value: "all", label: "All tickets" },
];
const STATUS_FILTERS = ["active", "OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED", "RESOLVED", "CLOSED"] as const;
const ACTIVE = ["OPEN", "IN_PROGRESS", "AWAITING_CUSTOMER", "ESCALATED"];

export default async function SupportDeskPage({ searchParams }: PageProps<"/admin/support">) {
  const user = await requireStaff("support.read", "/admin/support");
  const raw = await searchParams;
  const sp = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v])) as Record<string, string | undefined>;
  // Agents land on their own active queue; admins see everything that's active.
  const assignee = sp.assignee ?? (user.role === "SUPPORT" ? "me" : "all");
  const status = sp.status ?? "active";
  const filter = { q: sp.q || undefined, status: status === "any" ? undefined : status, priority: sp.priority || undefined, category: sp.category || undefined, assignee, page: sp.page || 1, pageSize: 20 };

  let data: Awaited<ReturnType<typeof listTickets>> | null = null;
  let error: string | null = null;
  try {
    data = await listTickets({ id: user.id, role: user.role }, filter);
  } catch (err) {
    if (!(err instanceof AppError)) throw err;
    error = err.message;
  }
  const agents = await listAgents();
  const params = { ...sp, assignee, status };
  const href = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...params, ...patch, page: undefined })) if (v) next.set(k, v);
    return `/admin/support?${next.toString()}`;
  };
  const counts = data?.statusCounts ?? {};
  const countFor = (s: string) => (s === "active" ? ACTIVE.reduce((n, x) => n + (counts[x] ?? 0), 0) : (counts[s] ?? 0));

  return (
    <div>
      <PageHeader title="Support desk" description="Customer tickets across payments, orders, delivery, refunds and accounts." />

      <div className="mb-4 flex flex-wrap items-center gap-1 border-b border-slate-200" role="tablist" aria-label="Assignment">
        {ASSIGNEE_TABS.map((t) => (
          <Link
            key={t.value}
            href={href({ assignee: t.value })}
            role="tab"
            aria-selected={assignee === t.value}
            data-testid={`support-tab-${t.value}`}
            className={cn("-mb-px border-b-2 px-4 py-2 text-sm font-medium", assignee === t.value ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800")}
          >
            {t.label}
          </Link>
        ))}
      </div>

      <div className="mb-4 flex flex-wrap gap-2" aria-label="Filter by status">
        {STATUS_FILTERS.map((s) => (
          <Link
            key={s}
            href={href({ status: s })}
            aria-current={status === s ? "true" : undefined}
            data-testid={`support-status-${s}`}
            className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm", status === s ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")}
          >
            {s === "active" ? "All active" : TICKET_STATUS_LABELS[s]}
            <span className="rounded-full bg-slate-100 px-1.5 text-xs tabular-nums text-slate-600">{countFor(s)}</span>
          </Link>
        ))}
        <Link href={href({ status: "any" })} aria-current={status === "any" ? "true" : undefined} className={cn("inline-flex items-center rounded-full border px-3 py-1 text-sm", status === "any" ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300")}>
          Any status
        </Link>
      </div>

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" action="/admin/support" method="get">
          <input type="hidden" name="status" value={status} />
          <label className="relative min-w-[16rem] flex-1">
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Search</span>
            <Search className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-slate-400" aria-hidden />
            <input name="q" defaultValue={sp.q} placeholder="Reference, subject or customer email" className="h-10 w-full rounded-lg border border-slate-300 pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30" data-testid="support-search" />
          </label>
          <label>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Priority</span>
            <select name="priority" defaultValue={sp.priority ?? ""} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" data-testid="support-priority-filter">
              <option value="">Any priority</option>
              {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((p) => (
                <option key={p} value={p}>
                  {p.charAt(0) + p.slice(1).toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Category</span>
            <select name="category" defaultValue={sp.category ?? ""} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" data-testid="support-category-filter">
              <option value="">Any category</option>
              {Object.entries(TICKET_CATEGORY_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1.5 block text-sm font-medium text-slate-700">Assignee</span>
            <select name="assignee" defaultValue={assignee} className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm" data-testid="support-assignee-filter">
              {ASSIGNEE_TABS.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
              {agents.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.firstName} {a.lastName}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={buttonClass("outline")}>
            Apply
          </button>
          {(sp.q || sp.priority || sp.category) && (
            <Link href={href({ q: undefined, priority: undefined, category: undefined })} className="h-10 content-center text-sm text-brand-700 hover:underline">
              Clear filters
            </Link>
          )}
        </form>

        {error ? (
          <div className="p-4">
            <Alert tone="error">{error}</Alert>
          </div>
        ) : !data || data.items.length === 0 ? (
          <EmptyState icon={Inbox} title="No tickets here" description={assignee === "me" ? "Nothing assigned to you matches these filters. Check the unassigned queue." : "No tickets match these filters."} className="py-16" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Ticket</Th>
                <Th>Customer</Th>
                <Th>Category</Th>
                <Th>Priority</Th>
                <Th>Status</Th>
                <Th>Assignee</Th>
                <Th className="text-right">Last activity</Th>
              </tr>
            </thead>
            <tbody data-testid="support-queue">
              {data.items.map((t) => (
                <tr key={t.id} className="hover:bg-slate-50" data-testid="support-queue-row">
                  <Td>
                    <Link href={`/admin/support/${t.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                      {t.subject}
                    </Link>
                    <p className="font-mono text-xs text-slate-500">
                      {t.reference} · {t._count.messages} message{t._count.messages === 1 ? "" : "s"}
                    </p>
                  </Td>
                  <Td>
                    <p className="text-slate-900">
                      {t.user.firstName} {t.user.lastName}
                    </p>
                    <p className="text-xs text-slate-500">{t.user.email}</p>
                  </Td>
                  <Td className="whitespace-nowrap">{TICKET_CATEGORY_LABELS[t.category]}</Td>
                  <Td>
                    <StatusBadge status={t.priority} />
                  </Td>
                  <Td>
                    <StatusBadge status={t.status} />
                  </Td>
                  <Td className="whitespace-nowrap">{t.assignedAgent ? `${t.assignedAgent.firstName} ${t.assignedAgent.lastName}${t.assignedAgent.id === user.id ? " (you)" : ""}` : <span className="text-slate-400">Unassigned</span>}</Td>
                  <Td className="whitespace-nowrap text-right text-slate-500">{timeAgo(t.lastActivityAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        {data && (
          <div className="px-4 pb-4">
            <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/support" params={params} />
          </div>
        )}
      </Card>
    </div>
  );
}

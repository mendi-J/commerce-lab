import type { Metadata } from "next";
import Link from "next/link";
import { requireStaff } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { listAuditLogs } from "@/server/admin/logs";
import { Alert, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { FilterBar, FilterDate, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, JsonDetails, TableCard, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Audit logs" };

/** Links an audited entity to its admin page where one exists. */
function entityHref(type: string, id: string | null, meta: unknown) {
  if (!id) return null;
  const ref = (meta as { reference?: string } | null)?.reference;
  switch (type) {
    case "Order": return `/admin/orders/${id}`;
    case "Payment": return ref ? `/admin/transactions/${ref}` : null;
    case "Refund": return `/admin/refunds/${id}`;
    case "Product": return `/admin/products/${id}`;
    case "User": return `/admin/customers/${id}`;
    case "SupportTicket": return `/admin/support/${id}`;
    default: return null;
  }
}

export default async function AuditLogsPage({ searchParams }: PageProps<"/admin/audit-logs">) {
  await requireStaff("audit.read", "/admin/audit-logs");
  const q = await searchParams;
  const params = { q: sp(q.q), actor: sp(q.actor), entityType: sp(q.entityType), result: sp(q.result), from: sp(q.from), to: sp(q.to), page: sp(q.page) };
  let data: Awaited<ReturnType<typeof listAuditLogs>> | null = null;
  let error: string | null = null;
  try {
    data = await listAuditLogs(Object.fromEntries(Object.entries(params).filter(([, v]) => v)));
  } catch (e) {
    if (!(e instanceof AppError)) throw e;
    error = e.message;
  }
  return (
    <>
      <PageHeader title="Audit logs" description="Security-relevant and business actions: who did what, to which record, and when." />
      <TableCard footer={data && <Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/audit-logs" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/audit-logs">
            <FilterSearch defaultValue={params.q} placeholder="Action (e.g. refund), entity ID or IP" />
            <FilterSearch name="actor" label="Actor" defaultValue={params.actor} placeholder="Email or surname" className="min-w-[180px] flex-none" />
            <FilterSelect name="entityType" label="Entity" defaultValue={params.entityType} options={(data?.entityTypes ?? []).map((t) => ({ value: t, label: t }))} />
            <FilterSelect name="result" label="Result" defaultValue={params.result} options={[{ value: "SUCCESS", label: "Success" }, { value: "FAILURE", label: "Failure" }]} />
            <FilterDate name="from" label="From" defaultValue={params.from} />
            <FilterDate name="to" label="To" defaultValue={params.to} />
          </FilterBar>
        </div>
        {error && <Alert tone="error" className="m-4">{error}</Alert>}
        <Table>
          <thead>
            <tr><Th>When</Th><Th>Actor</Th><Th>Action</Th><Th>Entity</Th><Th>Result</Th><Th>IP</Th><Th>Metadata</Th></tr>
          </thead>
          <tbody data-testid="audit-table">
            {data?.items.length === 0 && <EmptyRow colSpan={7} />}
            {data?.items.map((a) => {
              const href = entityHref(a.entityType, a.entityId, a.metadata);
              return (
                <tr key={a.id} className="align-top">
                  <Td className="whitespace-nowrap text-xs">{formatDateTime(a.createdAt)}</Td>
                  <Td className="text-xs">
                    {a.actor ? <><span className="font-medium text-slate-900">{a.actor.firstName} {a.actor.lastName}</span><span className="block text-slate-500">{a.actor.email}</span></> : <span className="text-slate-500">System</span>}
                    {a.actorRole && <span className="block text-[10px] uppercase tracking-wide text-slate-400">{a.actorRole}</span>}
                  </Td>
                  <Td className="font-mono text-xs text-slate-900">{a.action}</Td>
                  <Td className="text-xs">
                    {a.entityType}
                    {a.entityId && <span className="block font-mono text-[11px] text-slate-500">{href ? <Link href={href} className="text-brand-700 hover:underline">{a.entityId}</Link> : a.entityId}</span>}
                  </Td>
                  <Td><StatusBadge status={a.result} /></Td>
                  <Td className="whitespace-nowrap font-mono text-xs">{a.ipAddress ?? "—"}</Td>
                  <Td><JsonDetails value={a.metadata} summary="View" /></Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { RefreshCw } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { formatDateTime, formatNaira } from "@/lib/format";
import { listPayments } from "@/server/payments";
import { lagosMidnight } from "@/server/admin/date-range";
import { PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/admin/action-button";
import { FilterBar, FilterDate, FilterSearch, FilterSelect } from "@/components/admin/filter-bar";
import { EmptyRow, MethodLabel, QuickFilters, TableCard, cardSummary, hrefWith, sp } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Transactions" };

const STATUSES = ["SUCCESSFUL", "PENDING", "PROCESSING", "FAILED", "INITIATED", "CANCELLED", "REVERSED", "REFUNDED"];

export default async function TransactionsPage({ searchParams }: PageProps<"/admin/transactions">) {
  const staff = await requireStaff("payments.read", "/admin/transactions");
  const q = await searchParams;
  const params = { q: sp(q.q), status: sp(q.status), method: sp(q.method), purpose: sp(q.purpose), from: sp(q.from), to: sp(q.to), page: sp(q.page) };
  const filter: Record<string, unknown> = Object.fromEntries(Object.entries(params).filter(([, v]) => v));
  if (params.from) filter.from = lagosMidnight(params.from);
  if (params.to) filter.to = new Date(lagosMidnight(params.to).getTime() + 86_399_999);
  const data = await listPayments(filter, {});
  // Summary reflects every filter except status, so the status tabs show comparable counts.
  const totals = params.status ? (await listPayments({ ...filter, status: undefined, pageSize: 1 }, {})).summary : data.summary;
  const sum = (s: string) => totals.find((x) => x.status === s);
  const all = totals.reduce((a, s) => a + s.count, 0);
  return (
    <>
      <PageHeader
        title="Transactions"
        description="Every payment attempt across cards, transfers, USSD and wallet."
        actions={can(staff.role, "payments.write") ? (
          <ActionButton label={<><RefreshCw className="h-4 w-4" /> Reconcile pending</>} path="/api/v1/admin/payments/reconcile" success="Reconciliation finished" testId="payments-reconcile-all" variant="outline" size="md" confirm={{ title: "Reconcile open payments?", description: "Checks every initiated, pending or processing payment with the (simulated) provider: delayed transfers settle, timed-out authorisations fail and expired sessions close. Unpaid orders past their payment window are cancelled.", confirmLabel: "Run reconciliation" }} />
        ) : undefined}
      />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Successful", sum("SUCCESSFUL")],
          ["Pending / processing", { count: (sum("PENDING")?.count ?? 0) + (sum("PROCESSING")?.count ?? 0) + (sum("INITIATED")?.count ?? 0), amount: (sum("PENDING")?.amount ?? 0) + (sum("PROCESSING")?.amount ?? 0) + (sum("INITIATED")?.amount ?? 0) }],
          ["Failed", sum("FAILED")],
          ["Refunded / reversed", { count: (sum("REFUNDED")?.count ?? 0) + (sum("REVERSED")?.count ?? 0), amount: (sum("REFUNDED")?.amount ?? 0) + (sum("REVERSED")?.amount ?? 0) }],
        ].map(([label, v]) => {
          const val = v as { count: number; amount: number } | undefined;
          return (
            <div key={label as string} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs text-slate-500">{label as string}</p>
              <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{(val?.count ?? 0).toLocaleString("en-NG")}</p>
              <p className="text-xs tabular-nums text-slate-500">{formatNaira(val?.amount ?? 0)}</p>
            </div>
          );
        })}
      </div>
      <QuickFilters
        active={params.status}
        items={[{ value: "", label: "All", count: all }, ...STATUSES.filter((s) => sum(s)).map((s) => ({ value: s, label: statusLabel(s), count: sum(s)?.count }))].map((i) => ({ ...i, href: hrefWith("/admin/transactions", { ...params, status: i.value, page: undefined }) }))}
      />
      <TableCard footer={<Pagination page={data.page} pageSize={data.pageSize} total={data.total} basePath="/admin/transactions" params={params} />}>
        <div className="border-b border-slate-100 p-4">
          <FilterBar action="/admin/transactions" keep={params.status ? [["status", params.status]] : []}>
            <FilterSearch defaultValue={params.q} placeholder="Transaction ref, order ref or customer email" />
            <FilterSelect name="method" label="Method" defaultValue={params.method} options={[{ value: "CARD", label: "Card" }, { value: "BANK_TRANSFER", label: "Bank transfer" }, { value: "USSD", label: "USSD" }, { value: "WALLET", label: "Wallet" }]} />
            <FilterSelect name="purpose" label="Type" defaultValue={params.purpose} options={[{ value: "ORDER", label: "Order payment" }, { value: "WALLET_FUNDING", label: "Wallet top-up" }]} />
            <FilterDate name="from" label="From" defaultValue={params.from} />
            <FilterDate name="to" label="To" defaultValue={params.to} />
          </FilterBar>
        </div>
        <Table>
          <thead>
            <tr><Th>Reference</Th><Th>Customer</Th><Th>For</Th><Th>Method</Th><Th>Status</Th><Th>Created</Th><Th className="text-right">Amount</Th></tr>
          </thead>
          <tbody data-testid="transactions-table">
            {data.items.length === 0 && <EmptyRow colSpan={7} />}
            {data.items.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <Td>
                  <Link href={`/admin/transactions/${p.reference}`} className="font-mono text-xs font-medium text-brand-700 hover:underline">{p.reference}</Link>
                  {p.retryOfId && <span className="ml-1 text-xs text-slate-500">retry</span>}
                </Td>
                <Td>
                  <Link href={`/admin/customers/${p.user.id}`} className="hover:underline">{p.user.firstName} {p.user.lastName}</Link>
                  <span className="block text-xs text-slate-500">{p.user.email}</span>
                </Td>
                <Td className="text-sm">{p.purpose === "WALLET_FUNDING" ? "Wallet top-up" : p.order ? <Link href={`/admin/orders/${p.order.id}`} className="hover:underline">{p.order.reference}</Link> : "—"}</Td>
                <Td><MethodLabel method={p.method} /><span className="block text-xs text-slate-500">{cardSummary(p.metadata)}</span></Td>
                <Td>
                  <StatusBadge status={p.status} />
                  {p.failureReason && <span className="mt-0.5 block max-w-[220px] truncate text-xs text-red-700" title={p.failureReason}>{p.failureReason}</span>}
                </Td>
                <Td className="whitespace-nowrap text-xs">{formatDateTime(p.createdAt)}</Td>
                <Td className="text-right font-medium tabular-nums">{formatNaira(p.amount)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </TableCard>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { CreditCard } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { formatDateTime, formatNaira } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { METHOD_LABELS, paymentMethodDetail, type PaymentMetadata } from "@/components/checkout/types";
import { listPayments } from "@/server/payments";

export const metadata: Metadata = { title: "Transactions" };

const STATUSES = ["SUCCESSFUL", "PENDING", "PROCESSING", "FAILED", "CANCELLED", "REFUNDED", "REVERSED", "INITIATED"] as const;
const METHODS = ["CARD", "BANK_TRANSFER", "USSD", "WALLET"] as const;
const PAGE_SIZE = 15;

export default async function TransactionsPage({ searchParams }: PageProps<"/account/transactions">) {
  const user = await requireCustomer("/account/transactions");
  const sp = await searchParams;
  const status = STATUSES.find((s) => s === sp.status) ?? "";
  const method = METHODS.find((m) => m === sp.method) ?? "";
  const purpose = sp.purpose === "ORDER" || sp.purpose === "WALLET_FUNDING" ? sp.purpose : "";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const page = Math.max(1, Number(sp.page) || 1);
  const [result, all] = await Promise.all([
    listPayments({ status: status || undefined, method: method || undefined, purpose: purpose || undefined, q: q || undefined, page, pageSize: PAGE_SIZE }, { userId: user.id }),
    listPayments({ pageSize: 1 }, { userId: user.id }),
  ]);
  const filtered = !!(status || method || purpose || q);
  const chip = (s: string) => {
    const params = new URLSearchParams();
    if (method) params.set("method", method);
    if (purpose) params.set("purpose", purpose);
    if (q) params.set("q", q);
    if (s) params.set("status", s);
    const qs = params.toString();
    return qs ? `/account/transactions?${qs}` : "/account/transactions";
  };

  return (
    <div>
      <PageHeader title="Transactions" description="Every payment attempt on your account, including failed and retried payments and wallet top-ups." />

      <div className="mb-4 flex flex-wrap gap-2" data-testid="transaction-summary">
        <Link href={chip("")} className={cn("rounded-full border px-3 py-1 text-sm", !status ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>
          All · {all.total}
        </Link>
        {all.summary
          .sort((a, b) => b.count - a.count)
          .map((s) => (
            <Link key={s.status} href={chip(s.status)} className={cn("rounded-full border px-3 py-1 text-sm", status === s.status ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50")}>
              {statusLabel(s.status)} · {s.count} <span className="text-slate-400">({formatNaira(s.amount)})</span>
            </Link>
          ))}
      </div>

      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-slate-100 p-4" aria-label="Filter transactions">
          <input type="hidden" name="status" value={status} />
          <input name="q" defaultValue={q} placeholder="Transaction or order reference" aria-label="Search by reference" className="h-10 min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30" data-testid="transactions-search" />
          <select name="method" defaultValue={method} aria-label="Payment method" className="h-10 rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm shadow-sm" data-testid="transactions-method-filter">
            <option value="">All methods</option>
            {METHODS.map((m) => (
              <option key={m} value={m}>
                {METHOD_LABELS[m]}
              </option>
            ))}
          </select>
          <select name="purpose" defaultValue={purpose} aria-label="Type" className="h-10 rounded-lg border border-slate-300 bg-white px-3 pr-8 text-sm shadow-sm">
            <option value="">Orders & top-ups</option>
            <option value="ORDER">Order payments</option>
            <option value="WALLET_FUNDING">Wallet top-ups</option>
          </select>
          <Button type="submit" variant="outline">
            Apply
          </Button>
          {filtered && (
            <Link href="/account/transactions" className="self-center text-sm text-brand-700 hover:underline">
              Clear
            </Link>
          )}
        </form>

        {result.items.length === 0 ? (
          <EmptyState icon={CreditCard} title={filtered ? "No transactions match your filters" : "No transactions yet"} description={filtered ? "Try another status, method or reference." : "Payments you make for orders and wallet top-ups will appear here."} action={filtered ? <ButtonLink href="/account/transactions" variant="outline">Clear filters</ButtonLink> : undefined} />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Reference</Th>
                <Th>Date</Th>
                <Th>For</Th>
                <Th>Method</Th>
                <Th className="text-right">Amount</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody data-testid="transactions-list">
              {result.items.map((p) => (
                <tr key={p.id} className="hover:bg-slate-50" data-testid="transaction-row">
                  <Td>
                    <Link href={`/account/transactions/${p.reference}`} className="font-mono text-xs font-medium text-brand-700 hover:underline">
                      {p.reference}
                    </Link>
                    {p.retryOfId && <span className="ml-2 text-xs text-slate-400">retry</span>}
                  </Td>
                  <Td className="whitespace-nowrap text-slate-500">{formatDateTime(p.createdAt)}</Td>
                  <Td>{p.purpose === "WALLET_FUNDING" ? "Wallet top-up" : p.order ? <Link href={`/account/orders/${p.order.id}`} className="whitespace-nowrap font-mono text-xs hover:underline">{p.order.reference}</Link> : "—"}</Td>
                  <Td>{paymentMethodDetail({ method: p.method, metadata: p.metadata as PaymentMetadata })}</Td>
                  <Td className="text-right font-medium text-slate-900">{formatNaira(p.amount)}</Td>
                  <Td>
                    <StatusBadge status={p.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <div className="px-4 pb-4">
          <Pagination page={result.page} pageSize={result.pageSize} total={result.total} basePath="/account/transactions" params={{ status, method, purpose, q }} />
        </div>
      </Card>
    </div>
  );
}

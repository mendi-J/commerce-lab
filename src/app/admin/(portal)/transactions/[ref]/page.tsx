import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { AppError } from "@/lib/errors";
import { formatDateTime, formatNaira, titleCase } from "@/lib/format";
import { getPayment } from "@/server/payments";
import { auditTrail } from "@/server/admin/queues";
import { Alert, Card, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/admin/action-button";
import { DL, JsonDetails, MethodLabel, Timeline, cardSummary } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Transaction" };

const OPEN = ["INITIATED", "PENDING", "PROCESSING"];

export default async function TransactionDetail({ params }: PageProps<"/admin/transactions/[ref]">) {
  const { ref } = await params;
  const staff = await requireStaff("payments.read", `/admin/transactions/${ref}`);
  const p = await getPayment(decodeURIComponent(ref), {}).catch((e) => {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  });
  const canWrite = can(staff.role, "payments.write");
  const audit = can(staff.role, "audit.read") ? await auditTrail("Payment", p.id, 30) : [];
  const m = p.metadata as Record<string, unknown>;
  const open = OPEN.includes(p.status);
  const transferPending = p.method === "BANK_TRANSFER" && (p.status === "PENDING" || p.status === "INITIATED");
  const base = `/api/v1/admin/payments/${p.reference}`;

  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/admin/transactions" className="hover:underline">Transactions</Link>}
        title={<span className="flex flex-wrap items-center gap-3"><span className="font-mono text-xl">{p.reference}</span> <StatusBadge status={p.status} /></span>}
        description={`${formatNaira(p.amount)} · ${p.purpose === "WALLET_FUNDING" ? "Wallet top-up" : "Order payment"} · created ${formatDateTime(p.createdAt)}`}
        actions={
          canWrite ? (
            <>
              {open && <ActionButton label="Reconcile" path={`${base}/reconcile`} success="Payment reconciled" testId="payment-reconcile" />}
              {transferPending && (
                <>
                  <ActionButton label="Confirm transfer received" variant="primary" path={`${base}/transfer`} body={{ outcome: "success" }} success="Transfer confirmed" testId="payment-confirm-transfer" confirm={{ title: "Confirm this transfer?", description: `Only confirm once ${formatNaira(p.amount)} has arrived in the virtual account. The order will be marked paid.`, confirmLabel: "Confirm received" }} />
                  <ActionButton label="Mark failed" variant="danger" path={`${base}/transfer`} body={{ outcome: "failed" }} success="Transfer marked as failed" testId="payment-fail-transfer" confirm={{ title: "Mark this transfer failed?", description: "The customer will be told the payment didn't go through and can retry.", confirmLabel: "Mark failed", tone: "danger" }} />
                </>
              )}
            </>
          ) : undefined
        }
      />
      {p.failureReason && <Alert tone="error" className="mb-6" title={p.failureCode ?? "Payment failed"}>{p.failureReason}</Alert>}
      {typeof m.confirmAt === "string" && p.status === "PENDING" && <Alert tone="info" className="mb-6">Bank confirmation is delayed until {formatDateTime(m.confirmAt)}. Reconcile after that time to settle it.</Alert>}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Attempt timeline" description="Each state change recorded by the payment engine" />
            <div className="p-5">
              <Timeline
                items={[...p.attempts].reverse().map((a) => ({
                  id: a.id,
                  title: (
                    <span className="flex flex-wrap items-center gap-2">
                      <span>#{a.attemptNumber} {titleCase(a.action)}</span>
                      <span className="text-xs font-normal text-slate-500">{statusLabel(a.fromStatus)} → {statusLabel(a.toStatus)}</span>
                      {a.outcomeCode && <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">{a.outcomeCode}</span>}
                    </span>
                  ),
                  at: a.createdAt,
                  body: a.message,
                  meta: (
                    <span className="flex flex-wrap gap-3">
                      {a.durationMs !== null && <span>{a.durationMs} ms</span>}
                      <JsonDetails value={a.request} summary="Request (sanitised)" />
                    </span>
                  ),
                  tone: a.toStatus === "SUCCESSFUL" ? "good" : a.toStatus === "FAILED" ? "bad" : a.toStatus === "PENDING" || a.toStatus === "PROCESSING" ? "warn" : "default",
                }))}
                empty="No attempts recorded."
              />
            </div>
          </Card>

          {(p.retryOf || p.retries.length > 0) && (
            <Card>
              <CardHeader title="Retry chain" />
              <ul className="divide-y divide-slate-100 text-sm">
                {p.retryOf && (
                  <li className="flex items-center justify-between px-5 py-3">
                    <span>Retry of <Link href={`/admin/transactions/${p.retryOf.reference}`} className="font-mono text-xs text-brand-700 hover:underline">{p.retryOf.reference}</Link></span>
                    <StatusBadge status={p.retryOf.status} />
                  </li>
                )}
                {p.retries.map((r) => (
                  <li key={r.reference} className="flex items-center justify-between px-5 py-3">
                    <span>Retried as <Link href={`/admin/transactions/${r.reference}`} className="font-mono text-xs text-brand-700 hover:underline">{r.reference}</Link> <span className="text-xs text-slate-500">· {formatDateTime(r.createdAt)}</span></span>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {p.refunds.length > 0 && (
            <Card>
              <CardHeader title="Refunds against this payment" />
              <ul className="divide-y divide-slate-100 text-sm">
                {p.refunds.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/refunds/${r.id}`} className="flex items-center justify-between px-5 py-3 hover:bg-slate-50">
                      <span><span className="font-medium">{formatNaira(r.amount)}</span> <span className="text-xs text-slate-500">{r.reference} · {formatDateTime(r.createdAt)}</span></span>
                      <StatusBadge status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {p.walletTransactions.length > 0 && (
            <Card>
              <CardHeader title="Wallet entries" />
              <Table>
                <thead><tr><Th>Reference</Th><Th>Description</Th><Th>Type</Th><Th className="text-right">Amount</Th><Th className="text-right">Balance after</Th></tr></thead>
                <tbody>
                  {p.walletTransactions.map((w) => (
                    <tr key={w.id}>
                      <Td className="font-mono text-xs">{w.reference}</Td>
                      <Td>{w.description}</Td>
                      <Td>{titleCase(w.category)}</Td>
                      <Td className={`text-right tabular-nums ${w.type === "CREDIT" ? "text-emerald-700" : ""}`}>{w.type === "CREDIT" ? "+" : "−"}{formatNaira(w.amount)}</Td>
                      <Td className="text-right tabular-nums">{formatNaira(w.balanceAfter)}</Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}

          {audit.length > 0 && (
            <Card>
              <CardHeader title="Audit trail" />
              <div className="p-5">
                <Timeline items={audit.map((a) => ({ id: a.id, title: <span className="font-mono text-xs">{a.action}</span>, at: a.createdAt, meta: <span className="flex flex-wrap gap-3"><span>{a.actor ? `${a.actor.firstName} ${a.actor.lastName}` : a.actorRole ?? "System"}</span><JsonDetails value={a.metadata} summary="Metadata" /></span>, tone: a.result === "FAILURE" ? "bad" : "default" }))} />
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <div className="p-5">
              <DL
                cols={1}
                items={[
                  ["Amount", <span key="a" className="text-lg font-semibold">{formatNaira(p.amount)}</span>],
                  ...(p.refundedAmount ? [["Refunded", formatNaira(p.refundedAmount)] as [string, string]] : []),
                  ["Method", <span key="m"><MethodLabel method={p.method} />{cardSummary(p.metadata) && <span className="block text-xs text-slate-500">{cardSummary(p.metadata)}</span>}</span>],
                  ...(typeof m.ussdCode === "string" ? [["USSD code", <span key="u" className="font-mono">{m.ussdCode}</span>] as [string, React.ReactNode]] : []),
                  ["Status", <StatusBadge key="s" status={p.status} />],
                  ["Created", formatDateTime(p.createdAt)],
                  ["Completed", p.completedAt ? formatDateTime(p.completedAt) : "—"],
                  ...(p.expiresAt ? [["Expires", formatDateTime(p.expiresAt)] as [string, string]] : []),
                  ["Idempotency key", <span key="i" className="break-all font-mono text-xs">{p.idempotencyKey}</span>],
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Related" />
            <div className="p-5">
              <DL
                cols={1}
                items={[
                  ["Customer", <Link key="c" href={`/admin/customers/${p.user.id}`} className="text-brand-700 hover:underline">{p.user.firstName} {p.user.lastName}<span className="block text-xs text-slate-500">{p.user.email}</span></Link>],
                  ["Order", p.order ? <Link key="o" href={`/admin/orders/${p.order.id}`} className="text-brand-700 hover:underline">{p.order.reference} <span className="ml-1"><StatusBadge status={p.order.status} /></span></Link> : p.purpose === "WALLET_FUNDING" ? "Wallet top-up" : "—"],
                  ...(p.order ? [["Order total", formatNaira(p.order.total)] as [string, string]] : []),
                ]}
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

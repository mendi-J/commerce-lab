import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Flag } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { AppError } from "@/lib/errors";
import { formatDateTime, formatNaira, titleCase } from "@/lib/format";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Card, CardHeader } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { METHOD_LABELS, type PaymentMetadata } from "@/components/checkout/types";
import { Timeline, type TimelineEntry } from "@/components/orders/timeline";
import { AutoRefresh } from "@/components/orders/auto-refresh";
import { getPayment } from "@/server/payments";

export async function generateMetadata({ params }: PageProps<"/account/transactions/[ref]">): Promise<Metadata> {
  return { title: `Transaction ${(await params).ref}` };
}

async function load(ref: string, userId: string) {
  try {
    return await getPayment(ref, { userId });
  } catch (err) {
    if (err instanceof AppError && err.status === 404) notFound();
    throw err;
  }
}

export default async function TransactionPage({ params }: PageProps<"/account/transactions/[ref]">) {
  const { ref } = await params;
  const user = await requireCustomer(`/account/transactions/${ref}`);
  const p = await load(ref, user.id);
  const m = p.metadata as PaymentMetadata;
  const waiting = ["INITIATED", "PENDING", "PROCESSING"].includes(p.status);

  const details: [string, React.ReactNode][] = [
    ["Amount", <span key="a" className="font-semibold text-slate-900">{formatNaira(p.amount)}</span>],
    ["Type", p.purpose === "WALLET_FUNDING" ? "Wallet top-up" : "Order payment"],
    ["Method", METHOD_LABELS[p.method]],
  ];
  if (m.card) details.push(["Card", `${m.card.brand} •••• ${m.card.last4} (exp ${m.card.expiry})`], ["Cardholder", m.card.cardholderName]);
  if (p.method === "BANK_TRANSFER" && m.accountNumber) details.push(["Virtual account", `${m.bankName} · ${m.accountNumber}`], ["Account name", m.accountName ?? "—"]);
  if (p.method === "USSD") details.push(["Bank", m.bankName ?? "—"], ["USSD code", <span key="u" className="font-mono">{m.ussdCode}</span>]);
  if (p.method === "WALLET" && p.walletTransactions.length) details.push(["Wallet entry", <span key="w" className="font-mono text-xs">{p.walletTransactions.map((w) => w.reference).join(", ")}</span>]);
  details.push(["Created", formatDateTime(p.createdAt)]);
  if (p.completedAt) details.push(["Completed", formatDateTime(p.completedAt)]);
  if (p.expiresAt && waiting) details.push(["Expires", formatDateTime(p.expiresAt)]);
  if (p.refundedAmount > 0) details.push(["Refunded", formatNaira(p.refundedAmount)]);

  const attempts: TimelineEntry[] = p.attempts.map((a) => ({
    key: a.id,
    title: (
      <span>
        {titleCase(a.action)} <span className="font-normal text-slate-500">· {a.fromStatus === a.toStatus ? titleCase(a.toStatus) : `${titleCase(a.fromStatus)} → ${titleCase(a.toStatus)}`}</span>
      </span>
    ),
    at: a.createdAt,
    note: (
      <>
        {a.message}
        {a.outcomeCode && <span className="ml-1 font-mono text-xs text-slate-400">[{a.outcomeCode}]</span>}
        {a.durationMs != null && <span className="ml-1 text-xs text-slate-400">{a.durationMs}ms</span>}
      </>
    ),
    tone: ["FAILED", "CANCELLED", "REVERSED"].includes(a.toStatus) && a.fromStatus !== a.toStatus ? "error" : "done",
  }));

  return (
    <div className="space-y-6">
      {waiting && <AutoRefresh />}
      <div>
        <Link href="/account/transactions" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
          <ArrowLeft className="h-4 w-4" /> All transactions
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-mono text-2xl font-semibold tracking-tight text-slate-900">{p.reference}</h1>
            <div className="mt-2 flex items-center gap-2" data-testid="payment-status" data-status={p.status}>
              <StatusBadge status={p.status} />
              <span className="text-sm text-slate-500">{formatNaira(p.amount)}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {waiting && p.order && (
              <ButtonLink href={`/checkout/pay/${p.order.id}`} data-testid="continue-payment">
                Continue payment
              </ButtonLink>
            )}
            <ButtonLink href={`/account/support/new?payment=${p.reference}${p.order ? `&orderId=${p.order.id}` : ""}`} variant="outline" data-testid="report-problem">
              <Flag className="h-4 w-4" /> Report a problem
            </ButtonLink>
          </div>
        </div>
      </div>

      {p.status === "FAILED" && (
        <Alert tone="error" title="This payment failed">
          {p.failureReason ?? "The payment could not be completed."} No money was taken.
          {p.order && ["AWAITING_PAYMENT", "PAYMENT_PENDING"].includes(p.order.status) && (
            <>
              {" "}
              <Link href={`/checkout/pay/${p.order.id}`} className="font-medium underline">
                Try again
              </Link>
            </>
          )}
        </Alert>
      )}
      {p.status === "REVERSED" && (
        <Alert tone="info" title="This payment was reversed">
          {p.failureReason ?? "The order had already been paid or closed, so this payment was returned automatically."}
        </Alert>
      )}

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Attempt timeline" description="Every step this payment went through with the simulated gateway." />
          <div className="px-5 py-4">
            <Timeline entries={attempts} testId="payment-attempts" />
          </div>
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Details" />
            <dl className="divide-y divide-slate-100 text-sm">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 px-5 py-2.5">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="text-right text-slate-800">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {p.order && (
            <Card className="p-5 text-sm">
              <h2 className="font-semibold text-slate-900">Related order</h2>
              <div className="mt-2 flex items-center justify-between gap-2">
                <Link href={`/account/orders/${p.order.id}`} className="font-mono text-brand-700 hover:underline">
                  {p.order.reference}
                </Link>
                <StatusBadge status={p.order.status} />
              </div>
              <p className="mt-1 text-slate-500">Order total {formatNaira(p.order.total)}</p>
            </Card>
          )}

          {(p.retryOf || p.retries.length > 0) && (
            <Card className="p-5 text-sm" data-testid="retry-chain">
              <h2 className="font-semibold text-slate-900">Retry history</h2>
              <ul className="mt-2 space-y-2">
                {p.retryOf && (
                  <li className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">
                      Retry of{" "}
                      <Link href={`/account/transactions/${p.retryOf.reference}`} className="font-mono text-brand-700 hover:underline">
                        {p.retryOf.reference}
                      </Link>
                    </span>
                    <StatusBadge status={p.retryOf.status} />
                  </li>
                )}
                {p.retries.map((r) => (
                  <li key={r.reference} className="flex items-center justify-between gap-2">
                    <span className="text-slate-500">
                      Retried as{" "}
                      <Link href={`/account/transactions/${r.reference}`} className="font-mono text-brand-700 hover:underline">
                        {r.reference}
                      </Link>
                    </span>
                    <StatusBadge status={r.status} />
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {p.refunds.length > 0 && (
            <Card className="p-5 text-sm">
              <h2 className="font-semibold text-slate-900">Refunds</h2>
              <ul className="mt-2 space-y-2">
                {p.refunds.map((r) => (
                  <li key={r.id} className="flex items-center justify-between gap-2">
                    <Link href={`/account/refunds/${r.id}`} className="font-mono text-brand-700 hover:underline">
                      {r.reference}
                    </Link>
                    <span className="flex items-center gap-2">
                      {formatNaira(r.amount)} <StatusBadge status={r.status} />
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

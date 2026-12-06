import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Wallet } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { prisma } from "@/lib/db";
import { formatDateTime, formatNaira, titleCase } from "@/lib/format";
import { cn } from "@/lib/cn";
import { Card, CardHeader, EmptyState, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { StatusBadge } from "@/components/ui/status-badge";
import { WalletFunding } from "@/components/checkout/wallet-funding";
import { METHOD_LABELS, type Payment } from "@/components/checkout/types";
import { getWallet, listPayments, publicPayment, reconcilePayment } from "@/server/payments";
import { toClient } from "@/server/customer-views";

export const metadata: Metadata = { title: "Wallet" };

const CATEGORIES = ["FUNDING", "PAYMENT", "REFUND", "REVERSAL", "ADJUSTMENT"] as const;
const PAGE_SIZE = 15;

export default async function WalletPage({ searchParams }: PageProps<"/account/wallet">) {
  const user = await requireCustomer("/account/wallet");
  const sp = await searchParams;
  const category = CATEGORIES.find((c) => c === sp.category) ?? "";
  const page = Math.max(1, Number(sp.page) || 1);

  // Resume an unfinished top-up (e.g. a bank transfer awaiting confirmation).
  const open = await prisma.payment.findFirst({ where: { userId: user.id, purpose: "WALLET_FUNDING", status: { in: ["PENDING", "PROCESSING"] } }, orderBy: { createdAt: "desc" } });
  const pending = open ? await reconcilePayment(open) : null;
  const [wallet, fundings] = await Promise.all([
    getWallet(user.id, { category: category || undefined, page, pageSize: PAGE_SIZE }),
    listPayments({ purpose: "WALLET_FUNDING", pageSize: 5 }, { userId: user.id }),
  ]);
  const stillPending = pending && ["PENDING", "PROCESSING"].includes(pending.status) ? (toClient(publicPayment(pending)) as unknown as Payment) : null;

  return (
    <div className="space-y-6">
      <PageHeader title="Wallet" description="Fund your wallet for instant checkout. Refunds for wallet payments come back here." />

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="bg-gradient-to-br from-brand-700 to-brand-900 p-5 text-white md:col-span-1">
          <p className="flex items-center gap-2 text-sm text-brand-100">
            <Wallet className="h-4 w-4" /> Available balance
          </p>
          <p className="mt-2 text-3xl font-semibold tracking-tight" data-testid="wallet-balance">
            {formatNaira(wallet.wallet.balance)}
          </p>
          <p className="mt-1 text-xs text-brand-200">{wallet.wallet.isActive ? "Active" : "Inactive"} · NGN</p>
        </Card>
        <Card className="p-5">
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <ArrowDownLeft className="h-4 w-4 text-emerald-600" /> Total funded
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{formatNaira(wallet.totals.funded)}</p>
        </Card>
        <Card className="p-5">
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <ArrowUpRight className="h-4 w-4 text-slate-600" /> Total spent
          </p>
          <p className="mt-2 text-2xl font-semibold text-slate-900">{formatNaira(wallet.totals.spent)}</p>
        </Card>
      </div>

      <WalletFunding key={stillPending?.reference ?? "new"} pending={stillPending} />

      <div className="grid gap-6 xl:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader title="Wallet activity" />
          <nav className="flex flex-wrap gap-2 border-b border-slate-100 px-5 py-3" aria-label="Filter by category">
            {(["", ...CATEGORIES] as const).map((c) => (
              <Link key={c || "all"} href={c ? `/account/wallet?category=${c}` : "/account/wallet"} aria-current={category === c ? "page" : undefined} className={cn("rounded-full border px-3 py-1 text-xs", category === c ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-200 text-slate-600 hover:bg-slate-50")} data-testid={`wallet-filter-${c || "ALL"}`}>
                {c ? titleCase(c) : "All"}
              </Link>
            ))}
          </nav>
          {wallet.items.length === 0 ? (
            <EmptyState icon={Wallet} title={category ? `No ${titleCase(category).toLowerCase()} entries` : "No wallet activity yet"} description="Top-ups, wallet payments and refunds will appear here." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>Date</Th>
                  <Th>Description</Th>
                  <Th>Type</Th>
                  <Th className="text-right">Amount</Th>
                  <Th className="text-right">Balance</Th>
                </tr>
              </thead>
              <tbody data-testid="wallet-transactions">
                {wallet.items.map((t) => (
                  <tr key={t.id} data-testid="wallet-tx">
                    <Td className="whitespace-nowrap text-slate-500">{formatDateTime(t.createdAt)}</Td>
                    <Td>
                      <p className="text-slate-800">{t.description}</p>
                      <p className="font-mono text-xs text-slate-400">
                        {t.reference}
                        {t.payment && (
                          <>
                            {" · "}
                            <Link href={`/account/transactions/${t.payment.reference}`} className="text-brand-700 hover:underline">
                              {t.payment.reference}
                            </Link>
                          </>
                        )}
                      </p>
                    </Td>
                    <Td>{titleCase(t.category)}</Td>
                    <Td className={cn("text-right font-medium", t.type === "CREDIT" ? "text-emerald-700" : "text-slate-900")}>
                      {t.type === "CREDIT" ? "+" : "−"}
                      {formatNaira(t.amount)}
                    </Td>
                    <Td className="text-right text-slate-500">{formatNaira(t.balanceAfter)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <div className="px-5 pb-4">
            <Pagination page={wallet.page} pageSize={wallet.pageSize} total={wallet.total} basePath="/account/wallet" params={{ category }} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Recent top-ups" action={<Link href="/account/transactions?purpose=WALLET_FUNDING" className="text-sm text-brand-700 hover:underline">View all</Link>} />
          {fundings.items.length === 0 ? (
            <p className="px-5 py-4 text-sm text-slate-500">No top-ups yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100" data-testid="funding-history">
              {fundings.items.map((p) => (
                <li key={p.id} className="px-5 py-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <Link href={`/account/transactions/${p.reference}`} className="font-mono text-xs text-brand-700 hover:underline">
                      {p.reference}
                    </Link>
                    <StatusBadge status={p.status} />
                  </div>
                  <p className="mt-0.5 text-slate-600">
                    {formatNaira(p.amount)} · {METHOD_LABELS[p.method]}
                  </p>
                  <p className="text-xs text-slate-500">{formatDateTime(p.createdAt)}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, Banknote, CreditCard, LifeBuoy, Package, Users } from "lucide-react";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { formatNaira, timeAgo } from "@/lib/format";
import { getDashboard, supportOverview } from "@/server/admin/dashboard";
import { resolveRange } from "@/server/admin/date-range";
import { Card, CardHeader, PageHeader, Stat } from "@/components/ui/misc";
import { ButtonLink } from "@/components/ui/button";
import { StatusBadge, statusLabel } from "@/components/ui/status-badge";
import { DateRangeFilter } from "@/components/admin/date-range-filter";
import { BarList, OutcomeBar } from "@/components/admin/bar-list";
import { ColumnChart, RevenueTrendChart, TransactionsChart } from "@/components/admin/charts";
import { sp } from "@/components/admin/ui";
import { cn } from "@/lib/cn";

export const metadata: Metadata = { title: "Dashboard" };

function Delta({ value }: { value: number | null | undefined }) {
  if (value === undefined) return null;
  if (value === null) return <span className="text-slate-500">New this period</span>;
  const up = value >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className={cn("inline-flex items-center gap-0.5 font-medium", up ? "text-emerald-700" : "text-red-700")}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {up ? "+" : ""}
      {value}% <span className="font-normal text-slate-500">vs previous period</span>
    </span>
  );
}

function Metric({ id, label, value, hint, href }: { id: string; label: string; value: React.ReactNode; hint?: React.ReactNode; href?: string }) {
  const inner = (
    <div className={cn("h-full rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm", href && "transition-colors hover:border-slate-300 hover:bg-slate-50")} data-testid={`dashboard-metric-${id}`}>
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-slate-900">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

async function SupportHome({ userId, name }: { userId: string; name: string }) {
  const o = await supportOverview(userId);
  return (
    <>
      <PageHeader title={`Welcome back, ${name}`} description="Your support queue at a glance." actions={<ButtonLink href="/admin/support">Open support desk</ButtonLink>} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div data-testid="dashboard-metric-my-tickets"><Stat label="Assigned to me (open)" value={o.mine} icon={LifeBuoy} tone="brand" /></div>
        <div data-testid="dashboard-metric-unassigned"><Stat label="Unassigned" value={o.unassigned} hint="Open tickets with no agent" /></div>
        <div data-testid="dashboard-metric-escalated"><Stat label="Escalated" value={o.escalated} tone="red" /></div>
        <div data-testid="dashboard-metric-open-tickets"><Stat label="All open tickets" value={o.allOpen} hint={`${o.awaitingCustomer} of yours awaiting customer`} /></div>
      </div>
      <Card className="mt-6">
        <CardHeader title="My open tickets" description="Most recently active first" action={<ButtonLink href="/admin/support?assigned=me" variant="outline" size="sm">View all</ButtonLink>} />
        {o.recent.length ? (
          <ul className="divide-y divide-slate-100">
            {o.recent.map((t) => (
              <li key={t.id}>
                <Link href={`/admin/support/${t.id}`} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">{t.subject}</p>
                    <p className="text-xs text-slate-500">{t.reference} · {t.user.firstName} {t.user.lastName} · {timeAgo(t.lastActivityAt)}</p>
                  </div>
                  <span className="flex gap-1.5"><StatusBadge status={t.priority} /><StatusBadge status={t.status} /></span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-slate-500">No open tickets assigned to you. Pick one up from the unassigned queue.</p>
        )}
      </Card>
    </>
  );
}

const METHOD: Record<string, string> = { CARD: "Card", BANK_TRANSFER: "Bank transfer", USSD: "USSD", WALLET: "Wallet" };

export default async function AdminDashboard({ searchParams }: PageProps<"/admin">) {
  const user = await requireStaff(undefined, "/admin");
  if (!can(user.role, "dashboard.view")) return <SupportHome userId={user.id} name={user.firstName} />;
  const q = await searchParams;
  const range = resolveRange({ range: sp(q.range), from: sp(q.from), to: sp(q.to) });
  const d = await getDashboard(range);
  const m = d.metrics;
  const c = d.charts;
  const per = range.granularity === "hour" ? "hourly" : "daily";

  return (
    <>
      <PageHeader title="Dashboard" description={`${range.label} · ${range.fromDay === range.toDay ? range.fromDay : `${range.fromDay} to ${range.toDay}`} (Lagos time)`} actions={<DateRangeFilter preset={range.preset} fromDay={range.fromDay} toDay={range.toDay} />} />

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div data-testid="dashboard-metric-net-revenue"><Stat label="Net revenue" value={formatNaira(m.netRevenue)} icon={Banknote} tone="brand" hint={<><Delta value={d.deltas.netRevenue} /><br />Gross {formatNaira(m.grossRevenue)} − refunds {formatNaira(m.refundedAmount)}</>} /></div>
        <div data-testid="dashboard-metric-orders"><Stat label="Orders" value={m.orders.toLocaleString("en-NG")} icon={Package} tone="blue" hint={<Delta value={d.deltas.orders} />} /></div>
        <div data-testid="dashboard-metric-transactions"><Stat label="Transactions" value={m.transactions.toLocaleString("en-NG")} icon={CreditCard} tone="violet" hint={<Delta value={d.deltas.transactions} />} /></div>
        <div data-testid="dashboard-metric-new-customers"><Stat label="New customers" value={m.newCustomers.toLocaleString("en-NG")} icon={Users} tone="amber" hint={<Delta value={d.deltas.newCustomers} />} /></div>
      </section>

      <section aria-label="Operational metrics" className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Metric id="gross-revenue" label="Gross revenue" value={formatNaira(m.grossRevenue)} hint="Successful order payments" />
        <Metric id="total-customers" label="Total customers" value={m.totalCustomers} href="/admin/customers" />
        <Metric id="active-customers" label="Active customers" value={m.activeCustomers} hint="Signed in or ordered" />
        <Metric id="pending-orders" label="Pending orders" value={m.pendingOrders} hint="Awaiting payment" href="/admin/orders?status=AWAITING_PAYMENT" />
        <Metric id="completed-orders" label="Completed orders" value={m.completedOrders} hint="Delivered" href="/admin/orders?status=DELIVERED" />
        <Metric id="cancelled-orders" label="Cancelled orders" value={m.cancelledOrders} href="/admin/orders?status=CANCELLED" />
        <Metric id="successful-transactions" label="Successful payments" value={m.successfulTransactions} href="/admin/transactions?status=SUCCESSFUL" />
        <Metric id="failed-transactions" label="Failed payments" value={m.failedTransactions} href="/admin/transactions?status=FAILED" />
        <Metric id="pending-transactions" label="Pending payments" value={m.pendingTransactions} href="/admin/transactions?status=PENDING" />
        <Metric id="products" label="Products" value={m.totalProducts} hint={`${m.availableUnits.toLocaleString("en-NG")} units available`} href="/admin/products" />
        <Metric id="low-stock" label="Low / out of stock" value={`${m.lowStock} / ${m.outOfStock}`} href="/admin/inventory?stock=low" />
        <Metric id="open-refunds" label="Open refund requests" value={m.openRefunds} href="/admin/refunds?status=REQUESTED" />
        <Metric id="open-tickets" label="Open support tickets" value={m.openTickets} href="/admin/support" />
        <Metric id="refunded" label="Refunded" value={formatNaira(m.refundedAmount)} hint="Completed refunds" href="/admin/refunds?status=COMPLETED" />
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Sales trend" description={`Revenue from successful order payments, ${per}`} />
          <div className="p-4"><RevenueTrendChart data={c.salesTrend} /></div>
        </Card>
        <Card>
          <CardHeader title="Successful vs failed payments" description="All payment attempts in the period" />
          <div className="p-5"><OutcomeBar {...c.successVsFailed} /></div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title={range.granularity === "hour" ? "Hourly transactions" : "Daily transactions"} description="Successful and failed payment attempts" />
          <div className="p-4"><TransactionsChart data={c.dailyTransactions} /></div>
        </Card>
        <Card>
          <CardHeader title="Order status distribution" description="Orders placed in the period by current status" />
          <div className="p-5">
            <BarList testId="chart-order-status" valueLabel="Orders by status" rows={c.orderStatus.map((s) => ({ label: statusLabel(s.status), value: s.count, display: s.count.toLocaleString("en-NG"), href: `/admin/orders?status=${s.status}` }))} />
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Monthly revenue" description="Last 12 months (not affected by the date filter)" />
          <div className="p-4"><ColumnChart data={c.monthlyRevenue} xKey="month" yKey="revenue" label="Revenue" money /></div>
        </Card>
        <Card>
          <CardHeader title="Customer registrations" description={`New customer accounts, ${per}`} />
          <div className="p-4"><ColumnChart data={c.registrations} xKey="bucket" yKey="customers" label="New customers" /></div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Top-selling products" description="Units sold in paid orders (net of returns)" />
          <div className="p-5">
            <BarList testId="chart-top-products" valueLabel="Units sold" rows={c.topProducts.map((p) => ({ label: p.name, value: p.units, display: `${p.units} sold`, detail: `${p.name}: ${p.units} units, ${formatNaira(p.revenue)}`, href: `/admin/products/${p.id}` }))} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Category performance" description="Sales value of paid orders by category" />
          <div className="p-5">
            <BarList testId="chart-categories" valueLabel="Revenue by category" rows={c.categoryPerformance.map((r) => ({ label: r.name, value: r.revenue, display: formatNaira(r.revenue), detail: `${r.name}: ${r.units} units across ${r.orders} orders` }))} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Payment methods" description="Successful payments by method" />
          <div className="p-5">
            <BarList testId="chart-payment-methods" valueLabel="Amount by payment method" rows={c.paymentMethods.map((r) => ({ label: METHOD[r.method] ?? r.method, value: r.amount, display: formatNaira(r.amount), detail: `${r.count} payments`, href: `/admin/transactions?method=${r.method}&status=SUCCESSFUL` }))} />
            {c.paymentMethods.length > 0 && <p className="mt-3 text-xs text-slate-500">Includes wallet top-ups. Hover a row for the payment count.</p>}
          </div>
        </Card>
      </div>
    </>
  );
}

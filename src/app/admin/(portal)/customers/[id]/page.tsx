import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/auth/guards";
import { can } from "@/lib/auth/rbac";
import { AppError } from "@/lib/errors";
import { formatDate, formatDateTime, formatNaira, timeAgo, titleCase } from "@/lib/format";
import { getCustomer } from "@/server/admin/customers";
import { Alert, Badge, Card, CardHeader, PageHeader, Table, Td, Th } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { ActionButton } from "@/components/admin/action-button";
import { DL, EmptyRow, MethodLabel, Timeline } from "@/components/admin/ui";

export const metadata: Metadata = { title: "Customer" };

async function load(id: string) {
  try {
    return await getCustomer(id);
  } catch (e) {
    if (e instanceof AppError && e.status === 404) notFound();
    throw e;
  }
}

export default async function CustomerDetail({ params }: PageProps<"/admin/customers/[id]">) {
  const { id } = await params;
  const staff = await requireStaff("customers.read", `/admin/customers/${id}`);
  const c = await load(id);
  const canWrite = can(staff.role, "customers.write");
  const path = `/api/v1/admin/customers/${c.id}/status`;
  const name = `${c.firstName} ${c.lastName}`;

  const actions = canWrite ? (
    <>
      {c.status === "DEACTIVATION_REQUESTED" && (
        <>
          <ActionButton label="Approve deactivation" path={path} body={{ action: "approve_deactivation" }} variant="danger" success="Account deactivated" testId="customer-approve-deactivation" confirm={{ title: "Deactivate this account?", description: `${name} will be signed out everywhere and can no longer sign in. Order history is kept.`, confirmLabel: "Deactivate", tone: "danger" }} />
          <ActionButton label="Keep account active" path={path} body={{ action: "reject_deactivation" }} success="Deactivation request declined" testId="customer-reject-deactivation" confirm={{ title: "Decline deactivation request?", description: "The account returns to active." }} />
        </>
      )}
      {(c.status === "ACTIVE" || c.status === "DEACTIVATION_REQUESTED") && (
        <ActionButton label="Suspend" path={path} body={{ action: "suspend" }} variant="danger" success="Customer suspended" testId="customer-suspend" confirm={{ title: `Suspend ${name}?`, description: "They will be signed out of every device and blocked from signing in until reactivated.", confirmLabel: "Suspend", tone: "danger" }} />
      )}
      {(c.status === "SUSPENDED" || c.status === "DEACTIVATED") && (
        <ActionButton label="Reactivate" path={path} body={{ action: "reactivate" }} variant="primary" success="Customer reactivated" testId="customer-reactivate" confirm={{ title: `Reactivate ${name}?`, description: "They will be able to sign in and shop again." }} />
      )}
    </>
  ) : null;

  return (
    <>
      <PageHeader
        breadcrumb={<Link href="/admin/customers" className="hover:underline">Customers</Link>}
        title={<span className="flex flex-wrap items-center gap-3">{name} <StatusBadge status={c.status} /></span>}
        description={`${c.email} · customer since ${formatDate(c.createdAt)}`}
        actions={actions}
      />
      {!canWrite && <Alert tone="info" className="mb-4">You have read-only access to customer records.</Alert>}
      {c.deactivationRequest && c.status === "DEACTIVATION_REQUESTED" && (
        <Alert tone="warning" className="mb-4" title={`Deactivation requested ${timeAgo(c.deactivationRequest.at)}`}>
          {c.deactivationRequest.reason ? `Reason given: “${c.deactivationRequest.reason}”` : "No reason given."}
        </Alert>
      )}

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-5">
        {[
          ["Orders", c.stats.orders],
          ["Paid orders", c.stats.paidOrders],
          ["Total spent", formatNaira(c.stats.totalSpent)],
          ["Refunded", formatNaira(c.stats.refunded)],
          ["Wallet balance", formatNaira(c.stats.walletBalance)],
        ].map(([k, v]) => (
          <div key={String(k)} className="rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
            <p className="text-xs text-slate-500">{k}</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{v}</p>
          </div>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Profile" />
            <div className="p-5">
              <DL
                cols={1}
                items={[
                  ["Email", <span key="e" className="flex flex-wrap items-center gap-2">{c.email} {c.emailVerifiedAt ? <Badge tone="green">Verified</Badge> : <Badge tone="amber">Unverified</Badge>}</span>],
                  ["Phone", c.phone ? <span key="p" className="flex flex-wrap items-center gap-2">{c.phone} {c.phoneVerifiedAt ? <Badge tone="green">Verified</Badge> : <Badge>Unverified</Badge>}</span> : "—"],
                  ["Date of birth", c.profile?.dateOfBirth ? formatDate(c.profile.dateOfBirth) : "—"],
                  ["Gender", c.profile?.gender ? titleCase(c.profile.gender) : "—"],
                  ["Last sign-in", c.lastLoginAt ? formatDateTime(c.lastLoginAt) : "Never"],
                  ["Failed sign-in attempts", c.security.lockedUntil && c.security.lockedUntil > new Date() ? `${c.security.failedLoginCount} (locked until ${formatDateTime(c.security.lockedUntil)})` : c.security.failedLoginCount],
                ]}
              />
            </div>
          </Card>
          <Card>
            <CardHeader title="Onboarding" />
            <div className="space-y-2 p-5 text-sm">
              {c.onboarding.completed ? (
                <p className="text-emerald-700">Completed {formatDate(c.onboarding.completedAt)}</p>
              ) : (
                <p className="text-slate-700">In progress: step {c.onboarding.step} of {c.onboarding.totalSteps} ({c.onboarding.stepTitle})</p>
              )}
              <div className="h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                <div className="h-full rounded-full bg-brand-500" style={{ width: `${c.onboarding.completed ? 100 : Math.round(((c.onboarding.step - 1) / c.onboarding.totalSteps) * 100)}%` }} />
              </div>
              {c.onboarding.skipped.length > 0 && <p className="text-xs text-slate-500">Skipped: {c.onboarding.skipped.map(titleCase).join(", ")}</p>}
            </div>
          </Card>
          <Card>
            <CardHeader title="Addresses" description={`${c.addresses.length} saved`} />
            <ul className="divide-y divide-slate-100">
              {c.addresses.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No saved addresses.</li>}
              {c.addresses.map((a) => (
                <li key={a.id} className="px-5 py-3 text-sm">
                  <p className="flex items-center gap-2 font-medium text-slate-900">{a.recipientName} <Badge>{titleCase(a.addressType)}</Badge>{a.isDefault && <Badge tone="brand">Default</Badge>}</p>
                  <p className="text-slate-600">{a.street}, {a.city}, {a.state}</p>
                  <p className="text-xs text-slate-500">{a.phone}</p>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Active sessions" />
            <ul className="divide-y divide-slate-100">
              {c.sessions.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No active sessions.</li>}
              {c.sessions.map((s) => (
                <li key={s.id} className="px-5 py-3 text-xs text-slate-600">
                  <p className="truncate font-medium text-slate-800" title={s.userAgent ?? ""}>{s.userAgent?.slice(0, 60) ?? "Unknown device"}</p>
                  <p>{s.ipAddress ?? "—"} · last seen {timeAgo(s.lastSeenAt)}</p>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Recent orders" action={<Link href={`/admin/orders?q=${encodeURIComponent(c.email)}`} className="text-sm text-brand-700 hover:underline">All orders</Link>} />
            <Table>
              <thead><tr><Th>Order</Th><Th>Placed</Th><Th>Items</Th><Th>Status</Th><Th>Payment</Th><Th className="text-right">Total</Th></tr></thead>
              <tbody>
                {c.orders.length === 0 && <EmptyRow colSpan={6}>No orders yet.</EmptyRow>}
                {c.orders.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50">
                    <Td><Link href={`/admin/orders/${o.id}`} className="whitespace-nowrap font-medium text-brand-700 hover:underline">{o.reference}</Link></Td>
                    <Td className="whitespace-nowrap">{formatDate(o.createdAt)}</Td>
                    <Td>{o._count.items}</Td>
                    <Td><StatusBadge status={o.status} /></Td>
                    <Td><StatusBadge status={o.paymentStatus} /></Td>
                    <Td className="text-right tabular-nums">{formatNaira(o.total)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card>
            <CardHeader title="Recent payments" action={<Link href={`/admin/transactions?q=${encodeURIComponent(c.email)}`} className="text-sm text-brand-700 hover:underline">All transactions</Link>} />
            <Table>
              <thead><tr><Th>Reference</Th><Th>Date</Th><Th>Method</Th><Th>For</Th><Th>Status</Th><Th className="text-right">Amount</Th></tr></thead>
              <tbody>
                {c.payments.length === 0 && <EmptyRow colSpan={6}>No payments yet.</EmptyRow>}
                {c.payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <Td><Link href={`/admin/transactions/${p.reference}`} className="font-mono text-xs text-brand-700 hover:underline">{p.reference}</Link></Td>
                    <Td className="whitespace-nowrap">{formatDateTime(p.createdAt)}</Td>
                    <Td><MethodLabel method={p.method} /></Td>
                    <Td>{p.purpose === "WALLET_FUNDING" ? "Wallet top-up" : p.order?.reference ?? "Order"}</Td>
                    <Td><StatusBadge status={p.status} /></Td>
                    <Td className="text-right tabular-nums">{formatNaira(p.amount)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <div className="grid gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader title="Support tickets" />
              <ul className="divide-y divide-slate-100">
                {c.tickets.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No tickets.</li>}
                {c.tickets.map((t) => (
                  <li key={t.id}>
                    <Link href={`/admin/support/${t.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                      <span className="min-w-0"><span className="block truncate font-medium text-slate-900">{t.subject}</span><span className="text-xs text-slate-500">{t.reference} · {formatDate(t.createdAt)}</span></span>
                      <StatusBadge status={t.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Refunds" />
              <ul className="divide-y divide-slate-100">
                {c.refunds.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">No refunds.</li>}
                {c.refunds.map((r) => (
                  <li key={r.id}>
                    <Link href={`/admin/refunds/${r.id}`} className="flex items-center justify-between gap-3 px-5 py-3 text-sm hover:bg-slate-50">
                      <span><span className="block font-medium text-slate-900">{formatNaira(r.amount)} · {titleCase(r.reason)}</span><span className="text-xs text-slate-500">{r.reference} · {formatDate(r.createdAt)}</span></span>
                      <StatusBadge status={r.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
          <Card>
            <CardHeader title="Wallet" description={`Balance ${formatNaira(c.wallet?.balance ?? 0)}`} />
            <Table>
              <thead><tr><Th>Date</Th><Th>Description</Th><Th>Category</Th><Th className="text-right">Amount</Th><Th className="text-right">Balance after</Th></tr></thead>
              <tbody>
                {!c.wallet?.transactions.length && <EmptyRow colSpan={5}>No wallet activity.</EmptyRow>}
                {c.wallet?.transactions.map((t) => (
                  <tr key={t.id}>
                    <Td className="whitespace-nowrap">{formatDateTime(t.createdAt)}</Td>
                    <Td>{t.description}</Td>
                    <Td>{titleCase(t.category)}</Td>
                    <Td className={`text-right tabular-nums ${t.type === "CREDIT" ? "text-emerald-700" : "text-slate-900"}`}>{t.type === "CREDIT" ? "+" : "−"}{formatNaira(t.amount)}</Td>
                    <Td className="text-right tabular-nums">{formatNaira(t.balanceAfter)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          </Card>
          <Card>
            <CardHeader title="Recent activity" description="Actions by or on this account (audit log)" action={can(staff.role, "audit.read") ? <Link href={`/admin/audit-logs?q=${c.id}`} className="text-sm text-brand-700 hover:underline">Audit log</Link> : undefined} />
            <div className="p-5">
              <Timeline
                items={c.activity.map((a) => ({
                  id: a.id,
                  title: <span className="font-mono text-xs">{a.action}</span>,
                  at: a.createdAt,
                  tone: a.result === "FAILURE" ? "bad" : "default",
                  meta: `${a.actorId === c.id ? "Customer" : a.actorRole ?? "System"}${a.ipAddress ? ` · ${a.ipAddress}` : ""}`,
                }))}
                empty="No recorded activity."
              />
            </div>
          </Card>
        </div>
      </div>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Bell, ChevronRight, LifeBuoy, MapPin, Package, Shield, Sparkles, User, Wallet } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { formatDate, formatNaira, timeAgo } from "@/lib/format";
import { accountOverview } from "@/server/account-views";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Card, CardHeader, EmptyState, PageHeader, Stat } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";

export const metadata: Metadata = { title: "My account · CommerceLab" };

export default async function AccountOverviewPage() {
  const me = await requireCustomer("/account");
  const { user, recentOrders, orderCount, openTickets, unread, notifications } = await accountOverview(me.id);
  const onboarded = !!user.profile?.onboardingCompletedAt;
  const step = user.profile?.onboardingStep ?? 2;
  const hour = Number(new Intl.DateTimeFormat("en-NG", { hour: "numeric", hour12: false, timeZone: "Africa/Lagos" }).format(new Date()));
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-6" data-testid="account-overview">
      <PageHeader title={`${greeting}, ${user.firstName}`} description={`Member since ${formatDate(user.createdAt, { month: "long", year: "numeric" })}`} />

      {user.status === "DEACTIVATION_REQUESTED" && (
        <Alert tone="warning" title="Deactivation requested" action={<ButtonLink href="/account/preferences#deactivate" size="sm" variant="outline">Manage</ButtonLink>}>
          Your account is scheduled for deactivation. You can cancel this request from your preferences.
        </Alert>
      )}

      {!onboarded && (
        <Card className="flex flex-col gap-4 border-brand-200 bg-brand-50/60 p-5 sm:flex-row sm:items-center" data-testid="onboarding-prompt">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white text-brand-700 ring-1 ring-brand-200">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="flex-1">
            <p className="font-medium text-slate-900">Finish setting up your account</p>
            <p className="text-sm text-slate-600">You&apos;re on step {step} of 9. It takes about two minutes and helps us personalise your experience.</p>
            <div className="mt-2 h-1.5 max-w-xs overflow-hidden rounded-full bg-white">
              <div className="h-full rounded-full bg-brand-600" style={{ width: `${Math.round(((step - 1) / 8) * 100)}%` }} />
            </div>
          </div>
          <ButtonLink href="/onboarding" data-testid="onboarding-resume">
            Continue setup
          </ButtonLink>
        </Card>
      )}

      {onboarded && !user.emailVerifiedAt && (
        <Alert tone="warning" title="Verify your email" action={<ButtonLink href="/verify-email" size="sm" variant="outline">Verify</ButtonLink>}>
          We need to confirm {user.email} before we can send receipts.
        </Alert>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Link href="/account/wallet" className="block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Stat label="Wallet balance" value={<span data-testid="overview-wallet">{formatNaira(user.wallet?.balance ?? 0)}</span>} icon={Wallet} tone="brand" hint="Use it at checkout" />
        </Link>
        <Link href="/account/orders" className="block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Stat label="Orders" value={orderCount} icon={Package} tone="blue" hint="All time" />
        </Link>
        <Link href="/account/support" className="block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Stat label="Open tickets" value={<span data-testid="overview-open-tickets">{openTickets}</span>} icon={LifeBuoy} tone={openTickets ? "amber" : "slate"} hint="Support requests in progress" />
        </Link>
        <Link href="/account/notifications" className="block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
          <Stat label="Unread notifications" value={<span data-testid="overview-unread">{unread}</span>} icon={Bell} tone={unread ? "violet" : "slate"} />
        </Link>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <Card>
          <CardHeader title="Recent orders" action={<Link href="/account/orders" className="text-sm font-medium text-brand-700 hover:underline">View all</Link>} />
          {recentOrders.length === 0 ? (
            <EmptyState icon={Package} title="No orders yet" description="When you place an order, it will show up here." action={<ButtonLink href="/products">Start shopping</ButtonLink>} />
          ) : (
            <ul className="divide-y divide-slate-100" data-testid="overview-orders">
              {recentOrders.map((o) => (
                <li key={o.id}>
                  <Link href={`/account/orders/${o.id}`} className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900">{o.reference}</p>
                      <p className="text-xs text-slate-500">
                        {formatDate(o.createdAt)} · {o._count.items} item{o._count.items === 1 ? "" : "s"}
                      </p>
                    </div>
                    <StatusBadge status={o.status} />
                    <span className="w-28 text-right font-medium text-slate-900">{formatNaira(o.total)}</span>
                    <ChevronRight className="h-4 w-4 text-slate-400" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader title="Latest notifications" action={<Link href="/account/notifications" className="text-sm font-medium text-brand-700 hover:underline">See all</Link>} />
            {notifications.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">You&apos;re all caught up.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <li key={n.id} className="flex items-start gap-2 px-5 py-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.readAt ? "bg-transparent" : "bg-brand-600"}`} aria-hidden />
                    <div className="min-w-0">
                      <p className="truncate text-sm text-slate-800">{n.title}</p>
                      <p className="text-xs text-slate-500">{timeAgo(n.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card>
            <CardHeader title="Quick links" />
            <ul className="grid grid-cols-2 gap-1 p-3">
              {[
                { href: "/account/profile", label: "Edit profile", Icon: User },
                { href: "/account/addresses", label: `Addresses (${user._count.addresses})`, Icon: MapPin },
                { href: "/account/security", label: "Security", Icon: Shield },
                { href: "/account/support/new", label: "Get help", Icon: LifeBuoy },
              ].map(({ href, label, Icon }) => (
                <li key={href}>
                  <Link href={href} className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-100">
                    <Icon className="h-4 w-4 text-slate-400" /> {label}
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>
    </div>
  );
}

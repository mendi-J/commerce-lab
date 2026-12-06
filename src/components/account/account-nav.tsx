"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, CreditCard, LayoutGrid, LifeBuoy, MapPin, Package, RotateCcw, Settings2, Shield, User, Wallet } from "lucide-react";
import { cn } from "@/lib/cn";

export const ACCOUNT_NAV = [
  { href: "/account", label: "Overview", Icon: LayoutGrid, exact: true },
  { href: "/account/orders", label: "Orders", Icon: Package },
  { href: "/account/transactions", label: "Transactions", Icon: CreditCard },
  { href: "/account/wallet", label: "Wallet", Icon: Wallet },
  { href: "/account/refunds", label: "Refunds", Icon: RotateCcw },
  { href: "/account/support", label: "Support", Icon: LifeBuoy },
  { href: "/account/notifications", label: "Notifications", Icon: Bell },
  { href: "/account/profile", label: "Profile", Icon: User },
  { href: "/account/addresses", label: "Addresses", Icon: MapPin },
  { href: "/account/security", label: "Security", Icon: Shield },
  { href: "/account/preferences", label: "Preferences", Icon: Settings2 },
  { href: "/account/activity", label: "Account activity", Icon: Activity },
];

export function AccountNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Account" className="-mx-4 overflow-x-auto px-4 lg:mx-0 lg:px-0">
      <ul className="flex gap-1 lg:flex-col">
        {ACCOUNT_NAV.map(({ href, label, Icon, exact }) => {
          const active = exact ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
          return (
            <li key={href}>
              <Link href={href} aria-current={active ? "page" : undefined} className={cn("flex items-center gap-2.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm", active ? "bg-brand-50 font-medium text-brand-800" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900")}>
                <Icon className="h-4 w-4" /> {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

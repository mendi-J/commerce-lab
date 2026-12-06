import Link from "next/link";
import { ShieldCheck, Truck, RotateCcw, Headphones } from "lucide-react";

export function StoreFooter() {
  const cols = [
    { title: "Shop", links: [["All products", "/products"], ["Mobile phones", "/categories/mobile-phones"], ["Computers", "/categories/computers"], ["Groceries", "/categories/groceries"]] },
    { title: "Account", links: [["My account", "/account"], ["Orders", "/account/orders"], ["Wallet", "/account/wallet"], ["Notifications", "/account/notifications"]] },
    { title: "Help", links: [["Support centre", "/account/support"], ["Contact us", "/contact"], ["Refunds", "/account/refunds"], ["Track an order", "/account/orders"]] },
    { title: "Company", links: [["About CommerceLab", "/about"], ["API documentation", "/api-docs"], ["Staff sign in", "/admin/login"]] },
  ];
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="container-page grid gap-6 border-b border-slate-100 py-8 sm:grid-cols-2 lg:grid-cols-4">
        {[
          [Truck, "Nationwide delivery", "Standard, express or store pickup"],
          [ShieldCheck, "Secure payments", "Card, transfer, USSD and wallet"],
          [RotateCcw, "Easy refunds", "Request refunds within 14 days"],
          [Headphones, "Real support", "Tickets answered by our team"],
        ].map(([Icon, title, text]) => {
          const I = Icon as typeof Truck;
          return (
            <div key={title as string} className="flex items-start gap-3">
              <I className="h-6 w-6 shrink-0 text-brand-600" />
              <div>
                <p className="text-sm font-medium text-slate-900">{title as string}</p>
                <p className="text-sm text-slate-500">{text as string}</p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="container-page grid grid-cols-2 gap-8 py-10 md:grid-cols-4">
        {cols.map((c) => (
          <div key={c.title}>
            <p className="text-sm font-semibold text-slate-900">{c.title}</p>
            <ul className="mt-3 space-y-2 text-sm text-slate-600">
              {c.links.map(([label, href]) => (
                <li key={href + label}><Link href={href} className="hover:text-brand-700">{label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-slate-100 py-5 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} CommerceLab. A sandbox marketplace: all payments are simulated and no real money moves.
      </div>
    </footer>
  );
}

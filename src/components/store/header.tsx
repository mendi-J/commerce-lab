import Link from "next/link";
import { Bell, ShoppingCart, Store } from "lucide-react";
import { headerData } from "@/server/viewer";
import { isStaff } from "@/lib/auth/rbac";
import { SearchBox } from "./search-box";
import { UserMenu } from "./user-menu";
import { MobileNav } from "./mobile-nav";

export async function StoreHeader() {
  const { user, cartCount, unread, categories } = await headerData();
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="bg-slate-900 text-xs text-slate-200">
        <div className="container-page flex h-8 items-center justify-between">
          <p>Free standard delivery on orders over ₦150,000 · Pay with card, transfer, USSD or wallet</p>
          <div className="hidden gap-4 sm:flex">
            <Link href="/account/support" className="hover:text-white">Help centre</Link>
            <Link href="/account/orders" className="hover:text-white">Track order</Link>
          </div>
        </div>
      </div>
      <div className="container-page flex h-16 items-center gap-4">
        <MobileNav categories={categories} signedIn={!!user} />
        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold text-slate-900">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white">
            <Store className="h-5 w-5" />
          </span>
          <span className="hidden text-lg tracking-tight sm:inline">CommerceLab</span>
        </Link>
        <div className="hidden flex-1 md:block">
          <SearchBox />
        </div>
        <nav className="ml-auto flex items-center gap-1" aria-label="Account">
          {user && (
            <Link href="/account/notifications" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}>
              <Bell className="h-5 w-5" />
              {unread > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unread > 99 ? "99+" : unread}</span>}
            </Link>
          )}
          <Link href="/cart" className="relative rounded-lg p-2 text-slate-600 hover:bg-slate-100" aria-label={`Cart, ${cartCount} items`} data-testid="cart-link">
            <ShoppingCart className="h-5 w-5" />
            <span data-testid="cart-count" className={`absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[10px] font-semibold text-white ${cartCount ? "" : "hidden"}`}>
              {cartCount}
            </span>
          </Link>
          {user ? (
            <UserMenu name={user.firstName} email={user.email} staff={isStaff(user.role)} />
          ) : (
            <div className="hidden items-center gap-1 sm:flex">
              <Link href="/login" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">Sign in</Link>
              <Link href="/register" className="rounded-lg bg-brand-600 px-3 py-2 text-sm font-medium text-white hover:bg-brand-700">Create account</Link>
            </div>
          )}
        </nav>
      </div>
      <div className="container-page pb-3 md:hidden">
        <SearchBox />
      </div>
      <nav aria-label="Categories" className="hidden border-t border-slate-100 md:block">
        <div className="container-page flex h-10 items-center gap-5 overflow-x-auto text-sm text-slate-600">
          <Link href="/products" className="shrink-0 font-medium text-slate-900 hover:text-brand-700">All products</Link>
          {categories.map((c) => (
            <Link key={c.slug} href={`/categories/${c.slug}`} className="shrink-0 hover:text-brand-700">{c.name}</Link>
          ))}
        </div>
      </nav>
    </header>
  );
}

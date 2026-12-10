import "server-only";
import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/session";
import { CART_COOKIE, cartCount } from "./cart";
import { unreadCount } from "./notifications";
import { listCategories } from "./catalog";

/** Data the storefront header needs on every page. */
export async function headerData() {
  const [user, c] = await Promise.all([getCurrentUser(), cookies()]);
  const owner = user ? { userId: user.id } : c.get(CART_COOKIE)?.value ? { guestToken: c.get(CART_COOKIE)!.value } : null;
  const [count, unread, categories] = await Promise.all([cartCount(owner), user ? unreadCount(user.id) : 0, listCategories()]);
  return { user, cartCount: count, unread, categories: categories.map((c) => ({ name: c.name, slug: c.slug })) };
}

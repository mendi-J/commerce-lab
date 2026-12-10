import "server-only";
import { redirect } from "next/navigation";
import { getCurrentUser, type CurrentUser } from "./session";
import { can, isStaff, type Permission } from "./rbac";

/** Page guards for Server Components. API routes use the `route()` wrapper instead. */
export async function requireUser(returnTo = "/"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(returnTo)}`);
  return user;
}

export async function requireCustomer(returnTo = "/"): Promise<CurrentUser> {
  const user = await requireUser(returnTo);
  if (isStaff(user.role)) redirect("/admin");
  return user;
}

export async function requireStaff(permission?: Permission, returnTo = "/admin"): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/admin/login?next=${encodeURIComponent(returnTo)}`);
  if (!isStaff(user.role)) redirect("/forbidden");
  if (permission && !can(user.role, permission)) redirect("/admin/forbidden");
  return user;
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { requireStaff } from "@/lib/auth/guards";
import { getCurrentUser } from "@/lib/auth/session";
import { LoginRedirect } from "@/components/admin/login-redirect";
import { can } from "@/lib/auth/rbac";
import { ADMIN_NAV } from "@/components/admin/nav-config";
import { AdminSidebar } from "@/components/admin/sidebar";
import { SessionWatcher } from "@/components/store/session-watcher";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · CommerceLab Admin" } };

/** All /admin pages except /admin/login live in this route group and require a staff role. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Layouts don't know the requested path, so signed-out visitors are redirected client-side to keep
  // the deep link. Nothing below renders without a session.
  if (!(await getCurrentUser())) return <Suspense><LoginRedirect /></Suspense>;
  const user = await requireStaff();
  const sections = ADMIN_NAV.map((s) => ({ ...s, items: s.items.filter((i) => can(user.role, i.permission)) })).filter((s) => s.items.length);
  return (
    <div className="min-h-screen bg-slate-50">
      <AdminSidebar sections={sections} user={{ name: `${user.firstName} ${user.lastName}`, email: user.email, role: user.role }} />
      <SessionWatcher />
      <main id="main" className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">{children}</div>
      </main>
    </div>
  );
}

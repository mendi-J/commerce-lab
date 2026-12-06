import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/guards";
import { isStaff } from "@/lib/auth/rbac";
import { AccountNav } from "@/components/account/account-nav";

export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser("/account");
  if (isStaff(user.role)) redirect("/admin");
  return (
    <div className="container-page py-8">
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[220px_minmax(0,1fr)]">
        <aside className="min-w-0">
          <p className="mb-3 hidden px-3 text-xs font-semibold uppercase tracking-wide text-slate-400 lg:block">My account</p>
          <AccountNav />
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}

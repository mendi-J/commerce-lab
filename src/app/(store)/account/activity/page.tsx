import type { Metadata } from "next";
import { Activity } from "lucide-react";
import { requireCustomer } from "@/lib/auth/guards";
import { listActivity } from "@/server/account";
import { Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { ActivityList } from "@/components/account/activity-list";

export const metadata: Metadata = { title: "Account activity · CommerceLab" };

export default async function ActivityPage({ searchParams }: PageProps<"/account/activity">) {
  const user = await requireCustomer("/account/activity");
  const sp = await searchParams;
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const pageSize = 20;
  const { items, total } = await listActivity(user.id, { page, pageSize });
  return (
    <div>
      <PageHeader title="Account activity" description="A record of sign-ins and changes made on your account. If something looks unfamiliar, change your password." />
      <Card>
        {items.length === 0 ? <EmptyState icon={Activity} title="No activity yet" /> : <ActivityList items={items} />}
      </Card>
      <Pagination page={page} pageSize={pageSize} total={total} basePath="/account/activity" params={{}} />
    </div>
  );
}

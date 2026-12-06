import type { Metadata } from "next";
import { requireCustomer } from "@/lib/auth/guards";
import { listNotifications } from "@/server/notifications";
import { PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";
import { NotificationsList } from "@/components/account/notifications-list";

export const metadata: Metadata = { title: "Notifications · CommerceLab" };

export default async function NotificationsPage({ searchParams }: PageProps<"/account/notifications">) {
  const user = await requireCustomer("/account/notifications");
  const sp = await searchParams;
  const filter = sp.filter === "unread" ? "unread" : "all";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const pageSize = 20;
  const { items, total, unread } = await listNotifications(user.id, { page, pageSize, unreadOnly: filter === "unread" });
  return (
    <div>
      <PageHeader title="Notifications" description="Updates about your orders, payments, refunds and support tickets." />
      <NotificationsList
        filter={filter}
        unread={unread}
        items={items.map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, link: n.link, readAt: n.readAt?.toISOString() ?? null, createdAt: n.createdAt.toISOString() }))}
      />
      <Pagination page={page} pageSize={pageSize} total={total} basePath="/account/notifications" params={{ filter: filter === "unread" ? "unread" : undefined }} />
    </div>
  );
}

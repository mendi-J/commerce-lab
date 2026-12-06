"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Bell, CheckCheck, CreditCard, LifeBuoy, Megaphone, Package, RotateCcw, Shield, User } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/cn";
import { formatDateTime, timeAgo } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Alert, Card, EmptyState } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";

export type NotificationItem = { id: string; type: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };

const ICONS: [RegExp, React.ComponentType<{ className?: string }>, string][] = [
  [/^ORDER_/, Package, "bg-sky-50 text-sky-700"],
  [/^PAYMENT_/, CreditCard, "bg-emerald-50 text-emerald-700"],
  [/^REFUND_/, RotateCcw, "bg-amber-50 text-amber-700"],
  [/^TICKET_/, LifeBuoy, "bg-violet-50 text-violet-700"],
  [/^LOGIN_SECURITY$/, Shield, "bg-red-50 text-red-700"],
  [/^PROMOTION$/, Megaphone, "bg-pink-50 text-pink-700"],
  [/^(REGISTRATION|EMAIL_VERIFIED|PROFILE_UPDATED)$/, User, "bg-brand-50 text-brand-700"],
];
const iconFor = (type: string) => ICONS.find(([re]) => re.test(type)) ?? [null, Bell, "bg-slate-100 text-slate-600"];

export function NotificationsList({ items, unread, filter }: { items: NotificationItem[]; unread: number; filter: "all" | "unread" }) {
  const router = useRouter();
  const toast = useToast();
  const { formError, submitting, run } = useApiForm();
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const isRead = (n: NotificationItem) => !!n.readAt || readIds.has(n.id);

  const open = async (n: NotificationItem) => {
    if (!isRead(n)) {
      setReadIds((s) => new Set(s).add(n.id));
      await api(`/api/v1/notifications/${n.id}/read`, { method: "POST" }).catch(() => {});
    }
    if (n.link) router.push(n.link);
    router.refresh();
  };
  const markAll = async () => {
    const res = await run(() => api<{ updated: number }>("/api/v1/notifications/read-all", { method: "POST" }));
    if (res) {
      setReadIds(new Set(items.map((i) => i.id)));
      toast({ tone: "success", title: res.updated ? `Marked ${res.updated} as read` : "Everything is already read" });
      router.refresh();
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1" role="tablist" aria-label="Filter notifications">
          {(["all", "unread"] as const).map((f) => (
            <Link
              key={f}
              href={f === "all" ? "/account/notifications" : "/account/notifications?filter=unread"}
              role="tab"
              aria-selected={filter === f}
              data-testid={`notifications-filter-${f}`}
              className={cn("rounded-md px-3 py-1.5 text-sm font-medium", filter === f ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}
            >
              {f === "all" ? "All" : `Unread (${unread})`}
            </Link>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={markAll} loading={submitting} disabled={unread === 0} data-testid="notifications-mark-all">
          <CheckCheck className="h-4 w-4" /> Mark all as read
        </Button>
      </div>
      {formError && <Alert tone="error">{formError}</Alert>}
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={Bell} title={filter === "unread" ? "No unread notifications" : "No notifications yet"} description={filter === "unread" ? "You're all caught up." : "Order, payment and support updates will appear here."} />
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="notifications-list">
            {items.map((n) => {
              const [, Icon, tone] = iconFor(n.type);
              const read = isRead(n);
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => open(n)} className={cn("flex w-full items-start gap-3 px-5 py-4 text-left transition-colors hover:bg-slate-50", !read && "bg-brand-50/40")} data-testid="notification-item" data-unread={!read || undefined}>
                    <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", tone)}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block text-sm text-slate-900", !read && "font-semibold")}>{n.title}</span>
                      <span className="mt-0.5 block text-sm text-slate-600">{n.body}</span>
                      <time className="mt-1 block text-xs text-slate-400" dateTime={n.createdAt} title={formatDateTime(n.createdAt)} suppressHydrationWarning>
                        {timeAgo(n.createdAt)}
                      </time>
                    </span>
                    {!read && <span className="mt-2 h-2.5 w-2.5 shrink-0 rounded-full bg-brand-600" aria-label="Unread" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </div>
  );
}

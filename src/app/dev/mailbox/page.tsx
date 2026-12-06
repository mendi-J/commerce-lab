import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Inbox, Mail, MessageSquareText } from "lucide-react";
import { prisma } from "@/lib/db";
import { env } from "@/lib/env";
import { formatDateTime, timeAgo } from "@/lib/format";
import { Badge, Card, EmptyState, PageHeader } from "@/components/ui/misc";
import { Pagination } from "@/components/ui/pagination";

export const metadata: Metadata = { title: "Dev mailbox · CommerceLab", robots: { index: false } };

const PAGE_SIZE = 25;

/** Turns URLs and app-relative paths in a message body into links. */
function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p.replace(/^https?:\/\/[^/]+/, "") || "/"} className="break-all font-medium text-brand-700 underline" data-testid="mailbox-link">
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

export default async function DevMailboxPage({ searchParams }: PageProps<"/dev/mailbox">) {
  if (!env.devMailboxEnabled) notFound();
  const sp = await searchParams;
  const to = typeof sp.to === "string" ? sp.to.trim().toLowerCase() : "";
  const kind = sp.kind === "sms" ? "sms" : sp.kind === "email" ? "email" : "";
  const page = Math.max(1, Number(typeof sp.page === "string" ? sp.page : 1) || 1);
  const where = {
    ...(to ? { to: { contains: to, mode: "insensitive" as const } } : {}),
    ...(kind === "sms" ? { template: { startsWith: "sms." } } : kind === "email" ? { NOT: { template: { startsWith: "sms." } } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.emailMessage.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    prisma.emailMessage.count({ where }),
  ]);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader
        title="Development mailbox"
        description="Simulated emails and SMS messages sent by CommerceLab. Only available when DEV_MAILBOX_ENABLED is on — never in a real production deployment."
      />
      <form className="mb-4 flex flex-wrap items-end gap-2" action="/dev/mailbox" data-testid="mailbox-filter">
        <label className="flex-1 space-y-1 text-sm">
          <span className="block font-medium text-slate-700">Recipient</span>
          <input name="to" defaultValue={to} placeholder="email or phone, e.g. customer@commercelab.demo" className="block h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30" data-testid="mailbox-to" />
        </label>
        <label className="space-y-1 text-sm">
          <span className="block font-medium text-slate-700">Type</span>
          <select name="kind" defaultValue={kind} className="block h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm shadow-sm">
            <option value="">All</option>
            <option value="email">Email</option>
            <option value="sms">SMS</option>
          </select>
        </label>
        <button type="submit" className="h-10 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white hover:bg-brand-700">
          Filter
        </button>
        {(to || kind) && (
          <Link href="/dev/mailbox" className="flex h-10 items-center px-2 text-sm text-slate-600 hover:text-slate-900">
            Clear
          </Link>
        )}
      </form>
      <Card>
        {items.length === 0 ? (
          <EmptyState icon={Inbox} title="No messages" description={to ? `Nothing sent to “${to}” yet.` : "Messages appear here when the app sends verification codes, password resets and notifications."} />
        ) : (
          <ul className="divide-y divide-slate-100" data-testid="mailbox-list">
            {items.map((m, i) => {
              const sms = m.template.startsWith("sms.");
              return (
                <li key={m.id}>
                  <details className="group" open={page === 1 && i === 0} data-testid="mailbox-item">
                    <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-3 hover:bg-slate-50 [&::-webkit-details-marker]:hidden">
                      {sms ? <MessageSquareText className="h-4 w-4 shrink-0 text-violet-600" /> : <Mail className="h-4 w-4 shrink-0 text-sky-600" />}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-slate-900">{m.subject}</p>
                        <p className="truncate text-xs text-slate-500">To {m.to}</p>
                      </div>
                      <Badge tone={sms ? "violet" : "blue"}>{m.template}</Badge>
                      <time className="w-20 text-right text-xs text-slate-500" dateTime={m.createdAt.toISOString()} title={formatDateTime(m.createdAt)}>
                        {timeAgo(m.createdAt)}
                      </time>
                    </summary>
                    <div className="border-t border-slate-100 bg-slate-50 px-5 py-4">
                      <p className="mb-2 text-xs text-slate-500">{formatDateTime(m.createdAt)}</p>
                      <pre className="whitespace-pre-wrap break-words font-sans text-sm text-slate-800" data-testid="mailbox-body">
                        <Linkified text={m.body} />
                      </pre>
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} basePath="/dev/mailbox" params={{ to: to || undefined, kind: kind || undefined }} />
    </div>
  );
}

"use client";

import { TimeAgo } from "@/components/ui/time-ago";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Download, FileText, ImageIcon, RotateCcw, Send, Star } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/cn";
import { formatDateTime, formatNaira } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { Alert, Card, CardHeader } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { formatBytes } from "@/components/account/constants";
import { AttachmentPicker, checkAttachments } from "./attachment-picker";

export type TicketView = {
  id: string;
  reference: string;
  subject: string;
  category: string;
  categoryLabel: string;
  status: string;
  priority: string;
  createdAt: string;
  resolvedAt: string | null;
  closedAt: string | null;
  updatedAt: string;
  satisfactionRating: number | null;
  satisfactionComment: string | null;
  assignedAgent: { firstName: string; lastName: string } | null;
  order: { id: string; reference: string; status: string; total: number } | null;
  payment: { reference: string; method: string; status: string; amount: number } | null;
  messages: {
    id: string;
    kind: "MESSAGE" | "SYSTEM" | "INTERNAL_NOTE";
    body: string;
    createdAt: string;
    author: { id: string; firstName: string; lastName: string; role: { name: string } } | null;
    attachments: { id: string; fileName: string; mimeType: string; size: number }[];
  }[];
};

export function TicketThread({ ticket, userId, canReopen }: { ticket: TicketView; userId: string; canReopen: boolean }) {
  const closed = ticket.status === "CLOSED";
  const finished = ticket.status === "RESOLVED" || closed;
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
      <div className="min-w-0 space-y-6">
        <Card>
          <ol className="space-y-4 p-5" data-testid="ticket-messages" aria-label="Conversation">
            {ticket.messages.map((m) => {
              if (m.kind === "SYSTEM") {
                return (
                  <li key={m.id} className="flex items-center gap-3 text-xs text-slate-500" data-testid="ticket-system-message">
                    <span className="h-px flex-1 bg-slate-200" />
                    <span>
                      {m.body} · <TimeAgo date={m.createdAt} />
                    </span>
                    <span className="h-px flex-1 bg-slate-200" />
                  </li>
                );
              }
              const mine = m.author?.id === userId;
              const staff = m.author && m.author.role.name !== "CUSTOMER";
              return (
                <li key={m.id} className={cn("flex", mine ? "justify-end" : "justify-start")} data-testid="ticket-message" data-author={mine ? "me" : "agent"}>
                  <div className={cn("max-w-[85%] rounded-2xl px-4 py-3 sm:max-w-[75%]", mine ? "rounded-br-sm bg-brand-600 text-white" : "rounded-bl-sm border border-slate-200 bg-slate-50 text-slate-800")}>
                    <p className={cn("mb-1 text-xs font-medium", mine ? "text-brand-100" : "text-slate-500")}>
                      {mine ? "You" : staff ? `${m.author?.firstName} · CommerceLab Support` : `${m.author?.firstName ?? "Customer"}`} · <TimeAgo date={m.createdAt} />
                    </p>
                    <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
                    {m.attachments.length > 0 && (
                      <ul className="mt-2 flex flex-wrap gap-2">
                        {m.attachments.map((a) => (
                          <li key={a.id}>
                            <a
                              href={`/api/v1/support/attachments/${a.id}`}
                              target="_blank"
                              rel="noreferrer"
                              data-testid="ticket-attachment"
                              className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs", mine ? "bg-white/15 text-white hover:bg-white/25" : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-100")}
                            >
                              {a.mimeType.startsWith("image/") ? <ImageIcon className="h-3.5 w-3.5" /> : <FileText className="h-3.5 w-3.5" />}
                              <span className="max-w-40 truncate">{a.fileName}</span>
                              <span className="opacity-70">{formatBytes(a.size)}</span>
                              <Download className="h-3 w-3 opacity-70" />
                            </a>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </Card>

        {finished && !ticket.satisfactionRating && <RatingForm ticketId={ticket.id} />}
        {ticket.satisfactionRating && (
          <Card className="p-5" data-testid="ticket-rated">
            <p className="text-sm font-medium text-slate-900">Your rating</p>
            <div className="mt-1 flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((i) => (
                <Star key={i} className={cn("h-5 w-5", i <= (ticket.satisfactionRating ?? 0) ? "fill-amber-400 text-amber-400" : "fill-slate-200 text-slate-200")} aria-hidden />
              ))}
              <span className="sr-only">{ticket.satisfactionRating} out of 5</span>
            </div>
            {ticket.satisfactionComment && <p className="mt-2 text-sm text-slate-600">“{ticket.satisfactionComment}”</p>}
          </Card>
        )}

        {closed ? (
          <Alert tone="info" title="This ticket is closed" action={canReopen ? <ReopenButton ticketId={ticket.id} /> : undefined}>
            {canReopen ? "Reopen it if the issue isn't fixed." : <>The reopen window has passed. <Link href="/account/support/new" className="font-medium underline">Create a new ticket</Link>.</>}
          </Alert>
        ) : (
          <ReplyBox ticketId={ticket.id} resolved={ticket.status === "RESOLVED"} canReopen={canReopen} />
        )}
      </div>

      <aside className="space-y-4">
        <Card>
          <CardHeader title="Details" />
          <dl className="divide-y divide-slate-100 text-sm">
            {[
              ["Status", <StatusBadge key="s" status={ticket.status} />],
              ["Priority", <StatusBadge key="p" status={ticket.priority} />],
              ["Category", ticket.categoryLabel],
              ["Created", formatDateTime(ticket.createdAt)],
              ["Assigned to", ticket.assignedAgent ? `${ticket.assignedAgent.firstName} ${ticket.assignedAgent.lastName.charAt(0)}.` : "Awaiting assignment"],
            ].map(([k, v]) => (
              <div key={k as string} className="flex items-center justify-between gap-3 px-5 py-2.5">
                <dt className="text-slate-500">{k}</dt>
                <dd className="text-right text-slate-900">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>
        {(ticket.order || ticket.payment) && (
          <Card>
            <CardHeader title="Linked to" />
            <div className="space-y-3 p-5 text-sm">
              {ticket.order && (
                <Link href={`/account/orders/${ticket.order.id}`} className="block rounded-lg border border-slate-200 p-3 hover:bg-slate-50" data-testid="ticket-linked-order">
                  <p className="text-xs text-slate-500">Order</p>
                  <p className="font-medium text-slate-900">{ticket.order.reference}</p>
                  <p className="mt-1 flex items-center justify-between gap-2">
                    <StatusBadge status={ticket.order.status} /> <span>{formatNaira(ticket.order.total)}</span>
                  </p>
                </Link>
              )}
              {ticket.payment && (
                <Link href={`/account/transactions/${ticket.payment.reference}`} className="block rounded-lg border border-slate-200 p-3 hover:bg-slate-50" data-testid="ticket-linked-payment">
                  <p className="text-xs text-slate-500">Transaction</p>
                  <p className="font-medium text-slate-900">{ticket.payment.reference}</p>
                  <p className="mt-1 flex items-center justify-between gap-2">
                    <StatusBadge status={ticket.payment.status} /> <span>{formatNaira(ticket.payment.amount)}</span>
                  </p>
                </Link>
              )}
            </div>
          </Card>
        )}
      </aside>
    </div>
  );
}

function ReplyBox({ ticketId, resolved, canReopen }: { ticketId: string; resolved: boolean; canReopen: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return setErrors({ body: "Write a message" });
    const fileErr = checkAttachments(files);
    if (fileErr) return setErrors({ attachments: fileErr });
    const fd = new FormData();
    fd.append("body", body.trim());
    for (const f of files) fd.append("attachments", f);
    const res = await run(() => api(`/api/v1/support/tickets/${ticketId}/messages`, { formData: fd }));
    if (res) {
      setBody("");
      setFiles([]);
      toast({ tone: "success", title: "Reply sent" });
      router.refresh();
    }
  };
  return (
    <Card>
      <form onSubmit={submit} noValidate className="space-y-3 p-5" data-testid="ticket-reply-form">
        {resolved && (
          <Alert tone="success" title="Marked as resolved" action={canReopen ? <ReopenButton ticketId={ticketId} /> : undefined}>
            Still need help? Reply below and an agent will pick it back up.
          </Alert>
        )}
        {formError && <Alert tone="error">{formError}</Alert>}
        <Textarea label="Reply" rows={4} maxLength={5000} value={body} onChange={(e) => { setBody(e.target.value); clearField("body"); }} error={errors.body} placeholder="Type your message…" data-testid="ticket-reply" />
        <div className="flex flex-wrap items-start justify-between gap-3">
          <AttachmentPicker files={files} onChange={setFiles} error={errors.attachments} onError={(m) => setErrors((e) => ({ ...e, attachments: m ?? "" }))} testId="reply-attachments" />
          <Button type="submit" loading={submitting} data-testid="ticket-reply-submit">
            <Send className="h-4 w-4" /> Send reply
          </Button>
        </div>
      </form>
    </Card>
  );
}

function ReopenButton({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) return setErrors({ reason: "Tell us why you're reopening this ticket" });
    const res = await run(() => api(`/api/v1/support/tickets/${ticketId}/reopen`, { body: { reason: reason.trim() } }));
    if (res) {
      setOpen(false);
      toast({ tone: "success", title: "Ticket reopened" });
      router.refresh();
    }
  };
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)} data-testid="ticket-reopen">
        <RotateCcw className="h-4 w-4" /> Reopen
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} title="Reopen ticket" description="Let the support team know what's still wrong.">
        <form onSubmit={submit} noValidate className="space-y-4">
          {formError && <Alert tone="error">{formError}</Alert>}
          <Textarea label="Reason" required rows={4} maxLength={1000} value={reason} onChange={(e) => { setReason(e.target.value); clearField("reason"); }} error={errors.reason} data-testid="ticket-reopen-reason" />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" loading={submitting} data-testid="ticket-reopen-submit">
              Reopen ticket
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}

function RatingForm({ ticketId }: { ticketId: string }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run } = useApiForm();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState("");
  const labels = ["", "Very poor", "Poor", "Okay", "Good", "Excellent"];
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setErrors({ rating: "Choose a rating" });
    const res = await run(() => api(`/api/v1/support/tickets/${ticketId}/rating`, { body: { rating, comment: comment.trim() || undefined } }));
    if (res) {
      toast({ tone: "success", title: "Thanks for your feedback" });
      router.refresh();
    }
  };
  return (
    <Card>
      <form onSubmit={submit} noValidate className="space-y-3 p-5" data-testid="ticket-rating-form">
        <div>
          <p className="text-sm font-medium text-slate-900">How did we do?</p>
          <p className="text-xs text-slate-500">Rate the support you received on this ticket.</p>
        </div>
        {formError && <Alert tone="error">{formError}</Alert>}
        <div className="flex items-center gap-1" role="radiogroup" aria-label="Satisfaction rating" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={rating === i}
              aria-label={`${i} star${i === 1 ? "" : "s"} – ${labels[i]}`}
              onClick={() => { setRating(i); setErrors({}); }}
              onMouseEnter={() => setHover(i)}
              className="rounded p-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              data-testid={`ticket-rate-${i}`}
            >
              <Star className={cn("h-7 w-7 transition-colors", i <= (hover || rating) ? "fill-amber-400 text-amber-400" : "fill-slate-200 text-slate-200")} />
            </button>
          ))}
          <span className="ml-2 text-sm text-slate-600">{labels[hover || rating]}</span>
        </div>
        {errors.rating && <p role="alert" className="text-xs font-medium text-red-600">{errors.rating}</p>}
        <Textarea label="Comment" hint="Optional" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} data-testid="ticket-rating-comment" />
        <Button type="submit" loading={submitting} data-testid="ticket-rating-submit">
          Submit rating
        </Button>
      </form>
    </Card>
  );
}

"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Paperclip, Send, X } from "lucide-react";
import { api } from "@/lib/client";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { useApiForm } from "@/components/ui/use-api-form";
import { useToast } from "@/components/ui/toast";
import { Alert } from "@/components/ui/misc";

const MAX_FILES = 3;
const MAX_BYTES = 2 * 1024 * 1024;
const ACCEPT = "image/png,image/jpeg,image/webp,image/gif,application/pdf,text/plain";

export function ReplyComposer({ ticketId, ticketStatus, canWrite }: { ticketId: string; ticketStatus: string; canWrite: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run, clearField, setErrors } = useApiForm();
  const [body, setBody] = useState("");
  const [internal, setInternal] = useState(false);
  const [setStatus, setSetStatus] = useState<"AWAITING_CUSTOMER" | "IN_PROGRESS" | "RESOLVED">(ticketStatus === "ESCALATED" ? "IN_PROGRESS" : "AWAITING_CUSTOMER");
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);

  if (!canWrite) {
    return <Alert tone="info">You have read-only access to this ticket.</Alert>;
  }

  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = [...files, ...Array.from(list)];
    if (next.length > MAX_FILES) return setErrors({ attachments: `Attach up to ${MAX_FILES} files` });
    const big = next.find((f) => f.size > MAX_BYTES);
    if (big) return setErrors({ attachments: `${big.name} is larger than 2 MB` });
    clearField("attachments");
    setFiles(next);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return setErrors({ body: "Write a message" });
    const res = await run(async () => {
      const fd = new FormData();
      fd.set("body", body.trim());
      // Only send `internal` when true: the API coerces any non-empty string (even "false") to true.
      if (internal) fd.set("internal", "true");
      else fd.set("setStatus", setStatus);
      for (const f of files) fd.append("attachments", f);
      return api(`/api/v1/support/tickets/${ticketId}/messages`, { formData: fd });
    });
    if (res) {
      toast({ tone: "success", title: internal ? "Internal note added" : "Reply sent", description: internal ? "Only staff can see this note." : "The customer has been notified." });
      setBody("");
      setFiles([]);
      setInternal(false);
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} className={cn("rounded-xl border bg-white shadow-sm", internal ? "border-amber-300" : "border-slate-200")} data-testid="support-composer">
      <div className="flex items-center gap-1 border-b border-slate-100 px-3 pt-2" role="tablist" aria-label="Message type">
        {[
          { value: false, label: "Reply to customer" },
          { value: true, label: "Internal note" },
        ].map((t) => (
          <button
            key={t.label}
            type="button"
            role="tab"
            aria-selected={internal === t.value}
            onClick={() => setInternal(t.value)}
            data-testid={t.value ? "support-internal-toggle" : "support-reply-toggle"}
            className={cn("-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-medium", internal === t.value ? (t.value ? "border-amber-500 text-amber-800" : "border-brand-600 text-brand-700") : "border-transparent text-slate-500 hover:text-slate-800")}
          >
            {t.value && <Lock className="h-3.5 w-3.5" aria-hidden />}
            {t.label}
          </button>
        ))}
      </div>
      <div className="space-y-3 p-3">
        {formError && <Alert tone="error">{formError}</Alert>}
        <label className="block">
          <span className="sr-only">{internal ? "Internal note" : "Reply"}</span>
          <textarea
            value={body}
            onChange={(e) => {
              setBody(e.target.value);
              clearField("body");
            }}
            rows={4}
            maxLength={5000}
            placeholder={internal ? "Add a note for other agents. The customer won't see this." : "Write your reply to the customer…"}
            aria-invalid={!!errors.body || undefined}
            className={cn("block w-full resize-y rounded-lg border px-3 py-2 text-sm focus:outline-none focus:ring-2", internal ? "border-amber-200 bg-amber-50/50 focus:ring-amber-400/30" : "border-slate-300 focus:ring-brand-500/30", errors.body && "border-red-400")}
            data-testid="support-reply-body"
          />
          {errors.body && (
            <span role="alert" className="mt-1 block text-xs font-medium text-red-600">
              {errors.body}
            </span>
          )}
        </label>
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {files.map((f, i) => (
              <li key={`${f.name}-${i}`} className="inline-flex items-center gap-1.5 rounded-md bg-slate-100 px-2 py-1 text-xs text-slate-700">
                <Paperclip className="h-3 w-3" aria-hidden />
                {f.name} ({Math.ceil(f.size / 1024)} KB)
                <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`} className="text-slate-400 hover:text-slate-700">
                  <X className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {errors.attachments && (
          <p role="alert" className="text-xs font-medium text-red-600">
            {errors.attachments}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileInput} type="file" multiple accept={ACCEPT} className="sr-only" id={`attach-${ticketId}`} onChange={(e) => (addFiles(e.target.files), (e.target.value = ""))} data-testid="support-attach-input" />
          <label htmlFor={`attach-${ticketId}`} className="inline-flex cursor-pointer items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
            <Paperclip className="h-4 w-4" aria-hidden /> Attach
          </label>
          <span className="text-xs text-slate-400">Images, PDF or text · up to 3 files, 2 MB each</span>
          <div className="ml-auto flex items-center gap-2">
            {!internal && (
              <label className="flex items-center gap-2 text-sm text-slate-600">
                Then set status
                <select value={setStatus} onChange={(e) => setSetStatus(e.target.value as typeof setStatus)} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm" data-testid="support-reply-status">
                  <option value="AWAITING_CUSTOMER">Awaiting customer</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="RESOLVED">Resolved</option>
                </select>
              </label>
            )}
            <Button type="submit" loading={submitting} variant={internal ? "secondary" : "primary"} data-testid="support-reply">
              {internal ? <Lock className="h-4 w-4" aria-hidden /> : <Send className="h-4 w-4" aria-hidden />}
              {internal ? "Add note" : "Send reply"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

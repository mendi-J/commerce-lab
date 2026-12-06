"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/client";
import { formatDate, formatNaira } from "@/lib/format";
import { Button, ButtonLink } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { statusLabel } from "@/components/ui/status-badge";
import { TICKET_CATEGORY_LABELS } from "@/components/account/constants";
import { AttachmentPicker, checkAttachments } from "./attachment-picker";

type OrderOpt = { id: string; reference: string; total: number; status: string; createdAt: string };
type PaymentOpt = { reference: string; amount: number; method: string; status: string; orderId: string | null; createdAt: string };

export function NewTicketForm({ orders, payments, initialOrderId, initialPayment, initialCategory }: { orders: OrderOpt[]; payments: PaymentOpt[]; initialOrderId?: string; initialPayment?: string; initialCategory?: string }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, setErrors, formError, submitting, run, clearField } = useApiForm();
  const pay = payments.find((p) => p.reference === initialPayment);
  const ord = orders.find((o) => o.id === initialOrderId || o.reference === initialOrderId);
  const [v, setV] = useState({
    category: initialCategory && TICKET_CATEGORY_LABELS[initialCategory] ? initialCategory : pay ? "PAYMENT" : ord ? "ORDER" : "",
    subject: "",
    description: "",
    orderId: ord?.id ?? (pay?.orderId && orders.some((o) => o.id === pay.orderId) ? pay.orderId : ""),
    paymentReference: pay?.reference ?? "",
  });
  const [files, setFiles] = useState<File[]>([]);
  const set = (k: keyof typeof v, val: string) => {
    setV((x) => ({ ...x, [k]: val }));
    clearField(k);
  };
  const paymentsForOrder = v.orderId ? payments.filter((p) => p.orderId === v.orderId) : payments;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: Record<string, string> = {};
    if (!v.category) local.category = "Choose a category";
    if (v.subject.trim().length < 5) local.subject = "Subject must be at least 5 characters";
    if (v.description.trim().length < 20) local.description = "Describe the issue in at least 20 characters";
    const fileErr = checkAttachments(files);
    if (fileErr) local.attachments = fileErr;
    if (Object.keys(local).length) return setErrors(local);
    const fd = new FormData();
    fd.append("category", v.category);
    fd.append("subject", v.subject.trim());
    fd.append("description", v.description.trim());
    if (v.orderId) fd.append("orderId", v.orderId);
    if (v.paymentReference) fd.append("paymentReference", v.paymentReference);
    for (const f of files) fd.append("attachments", f);
    const res = await run(() => api<{ id: string; reference: string }>("/api/v1/support/tickets", { formData: fd }));
    if (res) {
      toast({ tone: "success", title: `Ticket ${res.reference} created`, description: "We'll notify you when an agent replies." });
      router.push(`/account/support/${res.id}`);
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5" data-testid="ticket-form">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Select label="Category" required value={v.category} onChange={(e) => set("category", e.target.value)} error={errors.category} data-testid="ticket-category">
          <option value="">Choose a category</option>
          {Object.entries(TICKET_CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </Select>
        <Input label="Subject" required maxLength={120} value={v.subject} onChange={(e) => set("subject", e.target.value)} error={errors.subject} placeholder="e.g. Payment debited but order unpaid" data-testid="ticket-subject" />
        <Select
          label="Related order"
          hint="Optional"
          value={v.orderId}
          onChange={(e) => {
            set("orderId", e.target.value);
            if (v.paymentReference && !payments.some((p) => p.reference === v.paymentReference && p.orderId === e.target.value)) set("paymentReference", "");
          }}
          error={errors.orderId}
          data-testid="ticket-order"
        >
          <option value="">No specific order</option>
          {orders.map((o) => (
            <option key={o.id} value={o.id}>
              {o.reference} · {formatNaira(o.total)} · {statusLabel(o.status)} · {formatDate(o.createdAt)}
            </option>
          ))}
        </Select>
        <Select label="Related transaction" hint="Optional" value={v.paymentReference} onChange={(e) => set("paymentReference", e.target.value)} error={errors.paymentReference} data-testid="ticket-payment">
          <option value="">No specific transaction</option>
          {paymentsForOrder.map((p) => (
            <option key={p.reference} value={p.reference}>
              {p.reference} · {formatNaira(p.amount)} · {p.method.replace("_", " ").toLowerCase()} · {statusLabel(p.status)}
            </option>
          ))}
        </Select>
      </div>
      <Textarea label="Describe the issue" required rows={6} maxLength={5000} value={v.description} onChange={(e) => set("description", e.target.value)} error={errors.description} hint={`${v.description.trim().length}/5000 · include what happened, when, and what you expected`} data-testid="ticket-description" />
      <div>
        <p className="mb-1.5 text-sm font-medium text-slate-700">Attachments</p>
        <AttachmentPicker files={files} onChange={setFiles} error={errors.attachments} onError={(m) => setErrors((e) => ({ ...e, attachments: m ?? "" }))} testId="ticket-attachments" />
      </div>
      <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 pt-4">
        <ButtonLink href="/account/support" variant="outline">
          Cancel
        </ButtonLink>
        <Button type="submit" loading={submitting} data-testid="ticket-submit">
          Submit ticket
        </Button>
      </div>
    </form>
  );
}

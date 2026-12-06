"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { statusLabel } from "@/components/ui/status-badge";
import { api } from "@/lib/client";

const COURIERS = ["GIG Logistics", "DHL Nigeria", "Kwik Delivery", "Sendbox", "CommerceLab Riders"];

/** Moves an order along its fulfilment path. Only transitions the server allows for this order are offered. */
export function OrderStatusForm({ orderId, allowed, deliveryMethod, courier, trackingNumber }: { orderId: string; allowed: string[]; deliveryMethod: string; courier: string | null; trackingNumber: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const options = allowed.filter((s) => s !== "CANCELLED");
  const [status, setStatus] = useState(options[0] ?? "");
  const [c, setC] = useState(courier ?? "");
  const [t, setT] = useState(trackingNumber ?? "");
  const [note, setNote] = useState("");
  if (!options.length) return <p className="text-sm text-slate-500">No further fulfilment steps from this status.</p>;
  const shipping = status === "SHIPPED" && deliveryMethod !== "PICKUP";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => api(`/api/v1/admin/orders/${orderId}/status`, { body: { status, note: note || undefined, ...(shipping ? { courier: c || undefined, trackingNumber: t || undefined } : {}) } }));
    if (ok) {
      toast({ tone: "success", title: `Order marked ${statusLabel(status).toLowerCase()}` });
      setNote("");
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3" data-testid="order-status-form">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Select label="Next status" value={status} onChange={(e) => { setStatus(e.target.value); clearField("status"); }} error={errors.status} data-testid="order-status-select">
        {options.map((s) => <option key={s} value={s}>{deliveryMethod === "PICKUP" && s === "DELIVERED" ? "Picked up by customer" : statusLabel(s)}</option>)}
      </Select>
      {shipping && (
        <>
          <Input label="Courier" list="couriers" value={c} onChange={(e) => setC(e.target.value)} error={errors.courier} data-testid="order-courier" />
          <datalist id="couriers">{COURIERS.map((x) => <option key={x} value={x} />)}</datalist>
          <Input label="Tracking number" required value={t} onChange={(e) => { setT(e.target.value); clearField("trackingNumber"); }} error={errors.trackingNumber} data-testid="order-tracking" />
        </>
      )}
      <Textarea label="Note (shown in order history)" rows={2} value={note} onChange={(e) => setNote(e.target.value)} error={errors.note} />
      <Button type="submit" className="w-full" loading={submitting} data-testid="order-status-submit">Update status</Button>
    </form>
  );
}

"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Textarea } from "@/components/ui/field";
import { Alert, Card, CardHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { useApiForm } from "@/components/ui/use-api-form";
import { api } from "@/lib/client";

type Opt = { label: string; fee: number; minDays: number; maxDays: number; enabled: boolean };
export type SettingsValue = {
  delivery: { STANDARD: Opt; EXPRESS: Opt; PICKUP: Opt & { pickupLocation: string }; freeDeliveryThreshold: number };
  commerce: { vatRate: number; paymentWindowMinutes: number; refundWindowDays: number; maxQuantityPerItem: number };
};
const METHODS = ["STANDARD", "EXPRESS", "PICKUP"] as const;

export function SettingsForm({ initial }: { initial: SettingsValue }) {
  const router = useRouter();
  const toast = useToast();
  const { errors, formError, submitting, run } = useApiForm();
  const [s, setS] = useState(initial);
  const setOpt = (m: (typeof METHODS)[number], k: string, v: string | boolean) => setS((p) => ({ ...p, delivery: { ...p.delivery, [m]: { ...p.delivery[m], [k]: v } } }));
  const setCom = (k: keyof SettingsValue["commerce"], v: string) => setS((p) => ({ ...p, commerce: { ...p.commerce, [k]: v } }));
  const e = (path: string) => errors[path];

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const res = await run(() => api<{ changed: string[] }>("/api/v1/admin/settings", { method: "PUT", body: s }));
    if (res) {
      toast({ tone: "success", title: res.changed.length ? "Settings saved" : "No changes to save", description: res.changed.length ? `${res.changed.length} value${res.changed.length === 1 ? "" : "s"} updated and recorded in the audit log.` : undefined });
      router.refresh();
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6" data-testid="settings-form">
      {formError && <Alert tone="error">{formError}</Alert>}
      <Card>
        <CardHeader title="Delivery options" description="Fees in whole Naira. Changes apply to new checkouts immediately." />
        <div className="divide-y divide-slate-100">
          {METHODS.map((m) => {
            const o = s.delivery[m];
            const p = `delivery.${m}`;
            return (
              <fieldset key={m} className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-5">
                <legend className="sr-only">{o.label}</legend>
                <Input label="Label" value={o.label} onChange={(x) => setOpt(m, "label", x.target.value)} error={e(`${p}.label`)} />
                <Input label="Fee (₦)" type="number" min={0} value={String(o.fee)} onChange={(x) => setOpt(m, "fee", x.target.value)} error={e(`${p}.fee`)} data-testid={`settings-${m.toLowerCase()}-fee`} />
                <Input label="Min days" type="number" min={0} value={String(o.minDays)} onChange={(x) => setOpt(m, "minDays", x.target.value)} error={e(`${p}.minDays`)} />
                <Input label="Max days" type="number" min={0} value={String(o.maxDays)} onChange={(x) => setOpt(m, "maxDays", x.target.value)} error={e(`${p}.maxDays`)} />
                <div className="flex items-end pb-2">
                  <Checkbox label="Offered at checkout" checked={o.enabled} onChange={(x) => setOpt(m, "enabled", x.target.checked)} error={e(`${p}.enabled`)} />
                </div>
                {m === "PICKUP" && <Textarea className="sm:col-span-2 lg:col-span-5" rows={2} label="Pickup location" value={s.delivery.PICKUP.pickupLocation} onChange={(x) => setOpt("PICKUP", "pickupLocation", x.target.value)} error={e("delivery.PICKUP.pickupLocation")} />}
              </fieldset>
            );
          })}
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <Input label="Free standard delivery from (₦)" type="number" min={0} value={String(s.delivery.freeDeliveryThreshold)} onChange={(x) => setS((p) => ({ ...p, delivery: { ...p.delivery, freeDeliveryThreshold: x.target.value as unknown as number } }))} error={e("delivery.freeDeliveryThreshold")} hint="Order subtotal at which standard delivery becomes free. 0 disables free delivery." data-testid="settings-free-threshold" />
          </div>
        </div>
      </Card>
      <Card>
        <CardHeader title="Checkout & orders" />
        <div className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-4">
          <Input label="VAT rate (%)" type="number" step="0.1" min={0} max={50} value={String(s.commerce.vatRate)} onChange={(x) => setCom("vatRate", x.target.value)} error={e("commerce.vatRate")} data-testid="settings-vat" />
          <Input label="Payment window (minutes)" type="number" min={5} max={1440} value={String(s.commerce.paymentWindowMinutes)} onChange={(x) => setCom("paymentWindowMinutes", x.target.value)} error={e("commerce.paymentWindowMinutes")} hint="Unpaid orders are cancelled after this" />
          <Input label="Refund window (days)" type="number" min={1} value={String(s.commerce.refundWindowDays)} onChange={(x) => setCom("refundWindowDays", x.target.value)} error={e("commerce.refundWindowDays")} hint="After delivery" />
          <Input label="Max quantity per item" type="number" min={1} max={100} value={String(s.commerce.maxQuantityPerItem)} onChange={(x) => setCom("maxQuantityPerItem", x.target.value)} error={e("commerce.maxQuantityPerItem")} />
        </div>
      </Card>
      <div className="flex justify-end">
        <Button type="submit" size="lg" loading={submitting} data-testid="settings-submit">Save settings</Button>
      </div>
    </form>
  );
}

"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox, Input, Select } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { useApiForm } from "@/components/ui/use-api-form";
import { api } from "@/lib/client";
import type { Address } from "@/components/checkout/types";

const EMPTY = { recipientName: "", phone: "", street: "", city: "", state: "", postalCode: "", addressType: "HOME", isDefault: false };

/** Inline "add a delivery address" form used during checkout. */
export function AddressForm({ states, defaults, onSaved, onCancel }: { states: string[]; defaults?: Partial<typeof EMPTY>; onSaved: (a: Address) => void; onCancel?: () => void }) {
  const [v, setV] = useState({ ...EMPTY, ...defaults });
  const { errors, formError, submitting, run, clearField } = useApiForm();
  const set = (k: keyof typeof EMPTY, value: string | boolean) => {
    setV((x) => ({ ...x, [k]: value }));
    clearField(k);
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await run(() => api<Address>("/api/v1/account/addresses", { body: { ...v, postalCode: v.postalCode || null } }));
    if (saved) onSaved(saved);
  };
  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-xl border border-slate-200 bg-slate-50/60 p-4" data-testid="address-form">
      {formError && <Alert tone="error">{formError}</Alert>}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input label="Recipient name" required value={v.recipientName} onChange={(e) => set("recipientName", e.target.value)} error={errors.recipientName} autoComplete="name" data-testid="address-recipient" />
        <Input label="Phone number" required type="tel" placeholder="08012345678" value={v.phone} onChange={(e) => set("phone", e.target.value)} error={errors.phone} autoComplete="tel" data-testid="address-phone" />
      </div>
      <Input label="Street address" required placeholder="House number, street, area" value={v.street} onChange={(e) => set("street", e.target.value)} error={errors.street} autoComplete="street-address" data-testid="address-street" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Input label="City" required value={v.city} onChange={(e) => set("city", e.target.value)} error={errors.city} autoComplete="address-level2" data-testid="address-city" />
        <Select label="State" required value={v.state} onChange={(e) => set("state", e.target.value)} error={errors.state} data-testid="address-state">
          <option value="">Select state</option>
          {states.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Input label="Postal code" inputMode="numeric" value={v.postalCode} onChange={(e) => set("postalCode", e.target.value)} error={errors.postalCode} hint="Optional, 6 digits" autoComplete="postal-code" />
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <Select label="Address type" value={v.addressType} onChange={(e) => set("addressType", e.target.value)} className="w-40">
          <option value="HOME">Home</option>
          <option value="WORK">Work</option>
          <option value="OTHER">Other</option>
        </Select>
        <Checkbox label="Make this my default address" checked={v.isDefault} onChange={(e) => set("isDefault", e.target.checked)} className="mt-6" />
      </div>
      <div className="flex gap-2">
        <Button type="submit" loading={submitting} data-testid="address-save">
          Save address
        </Button>
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

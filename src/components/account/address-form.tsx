"use client";

import { Checkbox, Input, Select } from "@/components/ui/field";
import { NIGERIAN_STATES } from "./constants";

export type AddressInput = {
  recipientName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  postalCode: string;
  addressType: "HOME" | "WORK" | "OTHER";
  isDefault: boolean;
};

export const emptyAddress = (defaults: Partial<AddressInput> = {}): AddressInput => ({
  recipientName: "",
  phone: "",
  street: "",
  city: "",
  state: "",
  postalCode: "",
  addressType: "HOME",
  isDefault: false,
  ...defaults,
});

const NG_PHONE = /^(\+234|234|0)[789][01]\d{8}$/;

/** Mirrors addressSchema in src/server/account.ts. */
export function validateAddress(a: AddressInput) {
  const e: Record<string, string> = {};
  if (a.recipientName.trim().length < 2) e.recipientName = "Recipient name is required";
  if (!NG_PHONE.test(a.phone.replace(/[\s-]/g, ""))) e.phone = "Enter a valid Nigerian phone number, e.g. 08012345678";
  if (a.street.trim().length < 5) e.street = "Enter the full street address";
  if (a.city.trim().length < 2) e.city = "City is required";
  if (!NIGERIAN_STATES.includes(a.state)) e.state = "Select a state";
  if (a.postalCode.trim() && !/^\d{6}$/.test(a.postalCode.trim())) e.postalCode = "Postal code must be 6 digits";
  return e;
}

export const addressPayload = (a: AddressInput) => ({ ...a, country: "Nigeria", postalCode: a.postalCode.trim() || null });

/** Controlled address fields. The parent owns submission. */
export function AddressFields({ value, onChange, errors, showDefault = true, idPrefix = "addr" }: { value: AddressInput; onChange: (v: AddressInput) => void; errors: Record<string, string>; showDefault?: boolean; idPrefix?: string }) {
  const set = <K extends keyof AddressInput>(k: K, v: AddressInput[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Input id={`${idPrefix}-name`} label="Recipient name" autoComplete="name" required value={value.recipientName} onChange={(e) => set("recipientName", e.target.value)} error={errors.recipientName} data-testid="address-recipient" />
      <Input id={`${idPrefix}-phone`} label="Phone number" type="tel" autoComplete="tel" required placeholder="08012345678" value={value.phone} onChange={(e) => set("phone", e.target.value)} error={errors.phone} data-testid="address-phone" />
      <Input id={`${idPrefix}-street`} className="sm:col-span-2" label="Street address" autoComplete="street-address" required placeholder="12 Admiralty Way, Lekki Phase 1" value={value.street} onChange={(e) => set("street", e.target.value)} error={errors.street} data-testid="address-street" />
      <Input id={`${idPrefix}-city`} label="City / town" autoComplete="address-level2" required value={value.city} onChange={(e) => set("city", e.target.value)} error={errors.city} data-testid="address-city" />
      <Select id={`${idPrefix}-state`} label="State" required value={value.state} onChange={(e) => set("state", e.target.value)} error={errors.state} data-testid="address-state">
        <option value="">Select a state</option>
        {NIGERIAN_STATES.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </Select>
      <Input id={`${idPrefix}-postal`} label="Postal code" hint="Optional, 6 digits" inputMode="numeric" maxLength={6} value={value.postalCode} onChange={(e) => set("postalCode", e.target.value.replace(/\D/g, ""))} error={errors.postalCode} data-testid="address-postal" />
      <Select id={`${idPrefix}-type`} label="Address type" value={value.addressType} onChange={(e) => set("addressType", e.target.value as AddressInput["addressType"])} error={errors.addressType} data-testid="address-type">
        <option value="HOME">Home</option>
        <option value="WORK">Work</option>
        <option value="OTHER">Other</option>
      </Select>
      <Input id={`${idPrefix}-country`} label="Country" value="Nigeria" disabled hint="We currently deliver within Nigeria only" />
      {showDefault && <Checkbox className="sm:col-span-2 self-end" label="Use as my default delivery address" checked={value.isDefault} onChange={(e) => set("isDefault", e.target.checked)} data-testid="address-default" />}
    </div>
  );
}

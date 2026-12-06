"use client";

import { useState } from "react";
import { Check, Copy, Hourglass, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Select } from "@/components/ui/field";
import { USSD_BANKS, USSD_PINS } from "@/lib/payment-sim";
import { formatCountdown, useCopy, useCountdown } from "./hooks";
import type { Payment } from "./types";

/** Bank picker shown before a USSD code is generated. */
export function UssdBankPicker({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  return (
    <Select label="Your bank" value={value} onChange={(e) => onChange(e.target.value)} error={error} data-testid="ussd-bank">
      <option value="">Select your bank</option>
      {USSD_BANKS.map((b) => (
        <option key={b.code} value={b.code}>
          {b.name} ({b.prefix}#)
        </option>
      ))}
    </Select>
  );
}

/** Dial-code instructions and the simulated PIN confirmation for a pending USSD payment. */
export function UssdPanel({ payment, onConfirm, confirming, pinError, onCancel, cancelling }: { payment: Payment; onConfirm: (pin: string) => void; confirming?: boolean; pinError?: string; onCancel: () => void; cancelling?: boolean }) {
  const [pin, setPin] = useState("");
  const [localError, setLocalError] = useState<string>();
  const remaining = useCountdown(payment.expiresAt);
  const { copied, copy } = useCopy();
  const code = payment.metadata.ussdCode ?? "";
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(pin)) return setLocalError("Enter your 4-digit PIN");
    setLocalError(undefined);
    onConfirm(pin);
  };
  return (
    <div className="space-y-4" data-testid="ussd-panel">
      <ol className="space-y-3 text-sm text-slate-700">
        <li>
          <span className="font-medium">1. Dial this code</span> on the phone linked to your {payment.metadata.bankName ?? "bank"} account:
          <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
            <span className="flex items-center gap-2 font-mono text-lg font-semibold tracking-wide text-slate-900" data-testid="ussd-code">
              <Phone className="h-4 w-4 text-brand-600" /> {code}
            </span>
            <button type="button" onClick={() => copy("code", code)} className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700" aria-label="Copy USSD code">
              {copied === "code" ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
        </li>
        <li>
          <span className="font-medium">2. Approve with your PIN.</span> In this sandbox, enter it below to simulate the bank&apos;s prompt.
        </li>
      </ol>
      <form onSubmit={submit} noValidate className="space-y-3">
        <Input
          label="USSD PIN"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={pin}
          onChange={(e) => {
            setPin(e.target.value.replace(/\D/g, "").slice(0, 4));
            setLocalError(undefined);
          }}
          error={localError ?? pinError}
          hint={
            <span>
              Sandbox PINs: {USSD_PINS.map((p) => `${p.pin} (${p.label.toLowerCase()})`).join(", ")}
            </span>
          }
          data-testid="ussd-pin"
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={confirming} disabled={cancelling} data-testid="ussd-submit">
            {confirming ? "Waiting for bank…" : "I've approved the payment"}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel} loading={cancelling} disabled={confirming} data-testid="payment-cancel">
            Cancel
          </Button>
        </div>
      </form>
      {remaining !== null && (
        <p className={`flex items-center gap-2 text-sm ${remaining < 120 ? "text-amber-700" : "text-slate-500"}`}>
          <Hourglass className="h-4 w-4" /> {remaining > 0 ? <>Code expires in <strong className="tabular-nums">{formatCountdown(remaining)}</strong></> : "Code expired — checking status…"}
        </p>
      )}
    </div>
  );
}

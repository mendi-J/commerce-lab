"use client";

import { Check, Copy, FlaskConical, Hourglass, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { formatNaira } from "@/lib/client";
import { TRANSFER_OUTCOMES, type TransferOutcome } from "@/lib/payment-sim";
import { formatCountdown, useCopy, useCountdown } from "./hooks";
import type { Payment } from "./types";

/** Virtual account details for a pending bank transfer, plus the sandbox control that stands in for the bank. */
export function TransferPanel({ payment, onSimulate, busy, onCancel, cancelling }: { payment: Payment; onSimulate: (o: TransferOutcome) => void; busy: TransferOutcome | null; onCancel: () => void; cancelling?: boolean }) {
  const m = payment.metadata;
  const remaining = useCountdown(payment.expiresAt);
  const { copied, copy } = useCopy();
  const confirmIn = useCountdown(m.confirmAt ?? null);
  const rows: { key: string; label: string; value: string; copyValue?: string; mono?: boolean }[] = [
    { key: "bank", label: "Bank", value: m.bankName ?? "—" },
    { key: "number", label: "Account number", value: m.accountNumber ?? "—", copyValue: m.accountNumber, mono: true },
    { key: "name", label: "Account name", value: m.accountName ?? "—" },
    { key: "amount", label: "Amount", value: formatNaira(payment.amount), copyValue: String(payment.amount) },
    { key: "ref", label: "Reference", value: payment.reference, copyValue: payment.reference, mono: true },
  ];
  return (
    <div className="space-y-4" data-testid="transfer-panel">
      <p className="text-sm text-slate-600">
        Transfer <strong>exactly {formatNaira(payment.amount)}</strong> to the account below from any Nigerian bank app. This account works for this payment only.
      </p>
      <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-slate-50">
        {rows.map((r) => (
          <div key={r.key} className="flex items-center justify-between gap-3 px-4 py-2.5">
            <dt className="text-sm text-slate-500">{r.label}</dt>
            <dd className="flex items-center gap-2 text-right">
              <span className={`text-sm font-semibold text-slate-900 ${r.mono ? "font-mono tracking-wide" : ""}`} data-testid={`transfer-${r.key}`}>
                {r.value}
              </span>
              {r.copyValue && (
                <button type="button" onClick={() => copy(r.key, r.copyValue!)} className="rounded p-1 text-slate-400 hover:bg-white hover:text-slate-700" aria-label={`Copy ${r.label.toLowerCase()}`}>
                  {copied === r.key ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
                </button>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {remaining !== null && (
        <p className={`flex items-center gap-2 text-sm ${remaining < 300 ? "text-amber-700" : "text-slate-600"}`} data-testid="transfer-expiry">
          <Hourglass className="h-4 w-4" /> {remaining > 0 ? <>Account expires in <strong className="tabular-nums">{formatCountdown(remaining)}</strong></> : "Account expired — checking status…"}
        </p>
      )}
      {m.confirmAt ? (
        <Alert tone="info" title="Transfer received, waiting for the bank">
          {confirmIn ? <>Confirmation is expected in about {confirmIn}s. This page updates automatically.</> : "Confirming now…"}
        </Alert>
      ) : m.customerConfirmedAt ? (
        <Alert tone="info" title="Transfer detected">
          We&apos;ve seen your transfer and are waiting for the bank to settle it. This page updates automatically.
        </Alert>
      ) : (
        <p className="flex items-center gap-2 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" /> Waiting for your transfer. We&apos;ll confirm automatically once it arrives.
        </p>
      )}

      <div className="rounded-xl border border-dashed border-violet-300 bg-violet-50/60 p-4">
        <p className="flex items-center gap-2 text-sm font-semibold text-violet-900">
          <FlaskConical className="h-4 w-4" /> Sandbox: simulate the bank
        </p>
        <p className="mt-1 text-xs text-violet-800">No real transfer is possible. Choose what the bank reports for this account; the server records the outcome.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {TRANSFER_OUTCOMES.map((o) => (
            <Button key={o.key} type="button" size="sm" variant={o.key === "success" ? "primary" : "outline"} loading={busy === o.key} disabled={!!busy} onClick={() => onSimulate(o.key)} data-testid={`transfer-simulate-${o.key}`}>
              {o.label}
            </Button>
          ))}
        </div>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onCancel} loading={cancelling} disabled={!!busy} data-testid="payment-cancel">
        Cancel this transfer and choose another method
      </Button>
    </div>
  );
}

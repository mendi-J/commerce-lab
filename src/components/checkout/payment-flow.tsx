"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { Building2, CheckCircle2, CreditCard, Loader2, Smartphone, Wallet, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { StatusBadge } from "@/components/ui/status-badge";
import { useToast } from "@/components/ui/toast";
import { api, ApiError, formatNaira, newIdempotencyKey, type FieldErrors } from "@/lib/client";
import type { TransferOutcome } from "@/lib/payment-sim";
import { cn } from "@/lib/cn";
import { CardForm, type CardInput } from "./card-form";
import { TransferPanel } from "./transfer-panel";
import { UssdBankPicker, UssdPanel } from "./ussd-panel";
import { usePaymentPoll } from "./hooks";
import { ACTIVE_PAYMENT, METHOD_LABELS, type Payment, type PaymentMethod } from "./types";

export type PaymentTarget = { kind: "order"; orderId: string } | { kind: "wallet" };

const METHOD_META: Record<PaymentMethod, { Icon: React.ComponentType<{ className?: string }>; hint: string }> = {
  CARD: { Icon: CreditCard, hint: "Visa, Mastercard or Verve" },
  BANK_TRANSFER: { Icon: Building2, hint: "Pay into a one-time account" },
  USSD: { Icon: Smartphone, hint: "Dial a code from your phone" },
  WALLET: { Icon: Wallet, hint: "Use your CommerceLab balance" },
};

type Busy = "initiate" | "card" | "ussd" | "cancel" | TransferOutcome | null;

/**
 * Drives one payment from method choice to a final outcome against the simulated gateway. Used for
 * order payments (checkout, retries) and wallet top-ups. Every attempt carries an idempotency key, so a
 * double click or a retried request after a network blip never creates a second charge.
 */
export function PaymentFlow({
  target,
  amount,
  methods,
  initialMethod,
  initialPayment = null,
  walletBalance = null,
  disabled,
  onSuccess,
  onChange,
}: {
  target: PaymentTarget;
  amount: number;
  methods: PaymentMethod[];
  initialMethod?: PaymentMethod | null;
  initialPayment?: Payment | null;
  walletBalance?: number | null;
  /** E.g. the order's payment window has closed. */
  disabled?: boolean;
  onSuccess: (p: Payment) => void;
  /** Called whenever the payment changes state (used to refresh surrounding server data). */
  onChange?: (p: Payment | null) => void;
}) {
  const toast = useToast();
  const startMethod = initialPayment && ACTIVE_PAYMENT.includes(initialPayment.status) ? initialPayment.method : initialMethod && methods.includes(initialMethod) ? initialMethod : methods[0];
  const [method, setMethod] = useState<PaymentMethod>(startMethod);
  const [payment, setPaymentState] = useState<Payment | null>(initialPayment && ACTIVE_PAYMENT.includes(initialPayment.status) ? initialPayment : null);
  const [busy, setBusy] = useState<Busy>(null);
  const [error, setError] = useState<string | null>(null);
  const [cardErrors, setCardErrors] = useState<FieldErrors>({});
  const [pinError, setPinError] = useState<string>();
  const [bankCode, setBankCode] = useState("");
  const [bankError, setBankError] = useState<string>();
  const key = useRef(newIdempotencyKey());
  const busyRef = useRef(false);
  const succeeded = useRef(false);

  const setPayment = useCallback(
    (p: Payment | null) => {
      setPaymentState(p);
      onChange?.(p);
      if (p?.status === "SUCCESSFUL" && !succeeded.current) {
        succeeded.current = true;
        onSuccess(p);
      }
      if (p && !ACTIVE_PAYMENT.includes(p.status)) key.current = newIdempotencyKey();
    },
    [onChange, onSuccess],
  );

  usePaymentPoll(payment, setPayment, { intervalMs: payment?.method === "BANK_TRANSFER" && !payment.metadata.confirmAt ? 4000 : 2500 });

  /** Runs one async step with a single in-flight guard and uniform error handling. */
  const step = async <T,>(name: Busy, fn: () => Promise<T>): Promise<T | undefined> => {
    if (busyRef.current) return undefined;
    busyRef.current = true;
    setBusy(name);
    setError(null);
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === "VALIDATION_ERROR" && Object.keys(err.fields).length) {
          if (name === "card") setCardErrors(err.fields);
          else if (name === "ussd") setPinError(err.fields.pin);
          else if (err.fields.bankCode) setBankError(err.fields.bankCode);
          else setError(Object.values(err.fields)[0] ?? err.message);
        } else if (err.code === "PAYMENT_IN_PROGRESS" && payment) {
          setError(err.message);
          const fresh = await api<Payment>(`/api/v1/payments/${payment.reference}`).catch(() => null);
          if (fresh) setPayment(fresh);
        } else {
          setError(err.message);
        }
        if (err.code === "ALREADY_PAID" || err.code === "ORDER_NOT_PAYABLE") onChange?.(null);
      } else {
        setError("Something went wrong. Please try again.");
      }
      return undefined;
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const initiate = async (m: PaymentMethod, extra: Record<string, unknown> = {}) => {
    const body = { method: m, idempotencyKey: key.current, ...extra };
    const res =
      target.kind === "order"
        ? await api<{ payment: Payment }>("/api/v1/payments", { body: { ...body, orderId: target.orderId } })
        : await api<{ payment: Payment }>("/api/v1/wallet/fund", { body: { ...body, amount } });
    return res.payment;
  };

  const reset = (m?: PaymentMethod) => {
    key.current = newIdempotencyKey();
    setPaymentState(null);
    setError(null);
    setCardErrors({});
    setPinError(undefined);
    if (m) setMethod(m);
  };

  const chooseMethod = (m: PaymentMethod) => {
    if (m === method && !payment) return;
    // An unused card attempt can simply be abandoned; the server supersedes it on the next initiation.
    reset(m);
  };

  const payByCard = (card: CardInput) =>
    step("card", async () => {
      setCardErrors({});
      let p = payment && payment.method === "CARD" && payment.status === "INITIATED" ? payment : null;
      if (!p) {
        p = await initiate("CARD");
        setPaymentState(p);
      }
      if (p.status !== "INITIATED") return setPayment(p);
      const res = await api<{ payment: Payment }>(`/api/v1/payments/${p.reference}/card`, { body: card });
      setPayment(res.payment);
      if (res.payment.status === "FAILED") toast({ tone: "error", title: "Payment failed", description: res.payment.failureReason ?? undefined });
    });

  const startTransfer = () => step("initiate", async () => setPayment(await initiate("BANK_TRANSFER")));

  const startUssd = () => {
    if (!bankCode) return setBankError("Choose your bank");
    setBankError(undefined);
    return step("initiate", async () => setPayment(await initiate("USSD", { bankCode })));
  };

  const payWithWallet = () =>
    step("initiate", async () => {
      const p = await initiate("WALLET");
      setPayment(p);
      if (p.status === "FAILED") toast({ tone: "error", title: "Wallet payment failed", description: p.failureReason ?? undefined });
    });

  const simulate = (o: TransferOutcome) =>
    step(o, async () => {
      const res = await api<{ payment: Payment }>(`/api/v1/payments/${payment!.reference}/transfer-simulation`, { body: { outcome: o } });
      setPayment(res.payment);
    });

  const confirmUssd = (pin: string) =>
    step("ussd", async () => {
      setPinError(undefined);
      const res = await api<{ payment: Payment }>(`/api/v1/payments/${payment!.reference}/ussd/confirm`, { body: { pin } });
      setPayment(res.payment);
    });

  const cancel = () =>
    step("cancel", async () => {
      const res = await api<{ payment: Payment }>(`/api/v1/payments/${payment!.reference}/cancel`, { body: {} });
      onChange?.(res.payment);
      reset();
      toast({ tone: "info", title: "Payment cancelled", description: "Choose a payment method to try again." });
    });

  const status = payment?.status;
  const locked = !!payment && (status === "PENDING" || status === "PROCESSING");
  const insufficientWallet = walletBalance !== null && walletBalance < amount;
  const finished = status === "SUCCESSFUL";

  return (
    <div className="space-y-5" data-testid="payment-flow">
      {!finished && (
        <fieldset disabled={locked || disabled || !!busy} className="grid gap-2 sm:grid-cols-2" aria-label="Payment method">
          <legend className="sr-only">Payment method</legend>
          {methods.map((m) => {
            const { Icon, hint } = METHOD_META[m];
            const selected = method === m;
            return (
              <label
                key={m}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60",
                  selected ? "border-brand-500 bg-brand-50/60 ring-1 ring-brand-500" : "border-slate-200 bg-white hover:border-slate-300",
                )}
                data-testid={`payment-method-${m}`}
              >
                <input type="radio" name="payment-method" value={m} checked={selected} onChange={() => chooseMethod(m)} className="sr-only" />
                <Icon className={cn("mt-0.5 h-5 w-5", selected ? "text-brand-700" : "text-slate-500")} />
                <span>
                  <span className="block text-sm font-medium text-slate-900">{METHOD_LABELS[m]}</span>
                  <span className="block text-xs text-slate-500">{m === "WALLET" && walletBalance !== null ? `Balance ${formatNaira(walletBalance)}` : hint}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
      )}

      {error && (
        <Alert tone="error" title="We couldn't complete that">
          {error}
        </Alert>
      )}

      {payment && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-sm" aria-live="polite">
          <span className="text-slate-600">
            Transaction <span className="font-mono text-slate-900">{payment.reference}</span>
          </span>
          <span data-testid="payment-status" data-status={payment.status}>
            <StatusBadge status={payment.status} />
          </span>
        </div>
      )}

      {disabled && !finished ? (
        <Alert tone="warning" title="Payment window closed">
          This order can no longer be paid. Your items were released back to stock.
        </Alert>
      ) : status === "SUCCESSFUL" ? (
        <Alert tone="success" title="Payment successful">
          {target.kind === "order" ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" /> Taking you to your confirmation…
            </span>
          ) : (
            <>
              {formatNaira(payment!.amount)} was added to your wallet.{" "}
              <button type="button" className="font-medium underline" onClick={() => reset()}>
                Make another top-up
              </button>
            </>
          )}
        </Alert>
      ) : status === "PROCESSING" ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white px-6 py-10 text-center" data-testid="payment-processing">
          <Loader2 className="h-8 w-8 animate-spin text-brand-600" />
          <p className="font-medium text-slate-900">Confirming with your bank…</p>
          <p className="max-w-sm text-sm text-slate-500">
            {payment!.metadata.resolveAt
              ? "The card issuer is taking longer than usual. Please don't pay again; this page updates automatically when we hear back."
              : "This usually takes a few seconds. Please don't close this page or pay again."}
          </p>
        </div>
      ) : status === "FAILED" || status === "CANCELLED" || status === "REVERSED" ? (
        <div className="space-y-3 rounded-xl border border-red-200 bg-red-50/50 p-4" data-testid="payment-failed">
          <p className="flex items-center gap-2 font-medium text-red-800">
            <XCircle className="h-5 w-5" /> {status === "REVERSED" ? "Payment reversed" : status === "CANCELLED" ? "Payment cancelled" : "Payment failed"}
          </p>
          <p className="text-sm text-red-900/80" data-testid="payment-failure-reason">
            {status === "REVERSED" ? "This order had already been paid or closed, so this payment was automatically reversed. No money was taken." : payment!.failureReason ?? "The payment could not be completed."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => reset(method)} data-testid="payment-retry">
              Try again
            </Button>
            {methods.length > 1 && (
              <Button size="sm" variant="outline" onClick={() => reset(methods.find((m) => m !== method) ?? method)} data-testid="payment-switch">
                Use another method
              </Button>
            )}
          </div>
        </div>
      ) : method === "CARD" ? (
        <CardForm amount={amount} onSubmit={payByCard} submitting={busy === "card"} serverErrors={cardErrors} disabled={disabled} />
      ) : method === "BANK_TRANSFER" ? (
        payment && status === "PENDING" ? (
          <TransferPanel payment={payment} onSimulate={simulate} busy={busy && busy !== "cancel" && busy !== "initiate" && busy !== "card" && busy !== "ussd" ? busy : null} onCancel={cancel} cancelling={busy === "cancel"} />
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">We&apos;ll generate a one-time account number for this payment. Transfer the exact amount and we&apos;ll confirm automatically.</p>
            <Button size="lg" className="w-full" onClick={startTransfer} loading={busy === "initiate"} disabled={disabled} data-testid="generate-account">
              Get account details
            </Button>
          </div>
        )
      ) : method === "USSD" ? (
        payment && status === "PENDING" ? (
          <UssdPanel payment={payment} onConfirm={confirmUssd} confirming={busy === "ussd"} pinError={pinError} onCancel={cancel} cancelling={busy === "cancel"} />
        ) : (
          <div className="space-y-3">
            <UssdBankPicker value={bankCode} onChange={(v) => { setBankCode(v); setBankError(undefined); }} error={bankError} />
            <Button size="lg" className="w-full" onClick={startUssd} loading={busy === "initiate"} disabled={disabled} data-testid="ussd-start">
              Get USSD code
            </Button>
          </div>
        )
      ) : (
        <div className="space-y-3" data-testid="wallet-panel">
          <div className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm">
            <span className="text-slate-600">Wallet balance</span>
            <span className="font-semibold text-slate-900">{formatNaira(walletBalance)}</span>
          </div>
          {insufficientWallet ? (
            <Alert tone="warning" title="Insufficient wallet balance" action={<Link href="/account/wallet" className="text-sm font-medium underline">Fund wallet</Link>}>
              You need {formatNaira(amount - (walletBalance ?? 0))} more to pay with your wallet. Top up or choose another method.
            </Alert>
          ) : (
            <p className="text-sm text-slate-600">
              {formatNaira(amount)} will be deducted instantly. Your new balance will be {formatNaira((walletBalance ?? 0) - amount)}.
            </p>
          )}
          <Button size="lg" className="w-full" onClick={payWithWallet} loading={busy === "initiate"} disabled={disabled || insufficientWallet} data-testid="wallet-pay">
            <CheckCircle2 className="h-4 w-4" /> Pay {formatNaira(amount)} from wallet
          </Button>
        </div>
      )}
    </div>
  );
}

"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Card, CardHeader } from "@/components/ui/misc";
import { useToast } from "@/components/ui/toast";
import { formatNaira } from "@/lib/client";
import { cn } from "@/lib/cn";
import { PaymentFlow } from "./payment-flow";
import { ACTIVE_PAYMENT, type Payment } from "./types";

const QUICK = [5_000, 10_000, 25_000, 50_000, 100_000];
const MIN = 100;
const MAX = 5_000_000;

/** Wallet top-up: choose an amount, then pay by card or bank transfer through the same simulated gateway. */
export function WalletFunding({ pending }: { pending: Payment | null }) {
  const router = useRouter();
  const toast = useToast();
  const [stage, setStage] = useState<"idle" | "amount" | "pay">(pending ? "pay" : "idle");
  const [amountText, setAmountText] = useState(pending ? String(pending.amount) : "");
  const [error, setError] = useState<string>();
  const [active, setActive] = useState(!!pending);
  const [flowKey, setFlowKey] = useState(0);
  const amount = Number(amountText.replace(/[^\d]/g, "")) || 0;

  const onSuccess = useCallback(
    (p: Payment) => {
      toast({ tone: "success", title: "Wallet funded", description: `${formatNaira(p.amount)} added to your balance.` });
      router.refresh();
    },
    [router, toast],
  );
  const onChange = useCallback(
    (p: Payment | null) => {
      setActive(!!p && ACTIVE_PAYMENT.includes(p.status) && p.status !== "INITIATED");
      if (p && !ACTIVE_PAYMENT.includes(p.status)) router.refresh();
    },
    [router],
  );

  const proceed = (e: React.FormEvent) => {
    e.preventDefault();
    if (amount < MIN) return setError(`Minimum top-up is ${formatNaira(MIN)}`);
    if (amount > MAX) return setError(`Maximum top-up is ${formatNaira(MAX)}`);
    setError(undefined);
    setFlowKey((k) => k + 1);
    setStage("pay");
  };

  if (stage === "idle") {
    return (
      <Button onClick={() => setStage("amount")} data-testid="fund-wallet">
        <Plus className="h-4 w-4" /> Fund wallet
      </Button>
    );
  }

  return (
    <Card className="w-full" data-testid="wallet-funding">
      <CardHeader
        title={stage === "pay" ? `Top up ${formatNaira(amount)}` : "Fund your wallet"}
        description={stage === "pay" ? "Pay by card or bank transfer. Your balance updates as soon as the payment succeeds." : "Choose how much to add."}
        action={
          !active && (
            <Button variant="ghost" size="sm" onClick={() => (stage === "pay" ? setStage("amount") : setStage("idle"))}>
              {stage === "pay" ? (
                <>
                  <ArrowLeft className="h-4 w-4" /> Change amount
                </>
              ) : (
                "Cancel"
              )}
            </Button>
          )
        }
      />
      <div className="px-5 py-4">
        {stage === "amount" ? (
          <form onSubmit={proceed} noValidate className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {QUICK.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setAmountText(String(q));
                    setError(undefined);
                  }}
                  className={cn("rounded-full border px-3 py-1.5 text-sm", amount === q ? "border-brand-600 bg-brand-50 text-brand-800" : "border-slate-300 bg-white hover:bg-slate-50")}
                >
                  {formatNaira(q)}
                </button>
              ))}
            </div>
            <Input
              label="Amount (₦)"
              inputMode="numeric"
              value={amountText ? Number(amountText.replace(/[^\d]/g, "") || 0).toLocaleString("en-NG") : ""}
              onChange={(e) => {
                setAmountText(e.target.value.replace(/[^\d]/g, "").slice(0, 7));
                setError(undefined);
              }}
              error={error}
              hint={`Between ${formatNaira(MIN)} and ${formatNaira(MAX)}`}
              className="max-w-xs"
              data-testid="fund-amount"
            />
            <Button type="submit" data-testid="fund-continue">
              Continue
            </Button>
          </form>
        ) : (
          <PaymentFlow key={flowKey} target={{ kind: "wallet" }} amount={amount} methods={["CARD", "BANK_TRANSFER"]} initialPayment={flowKey === 0 ? pending : null} onSuccess={onSuccess} onChange={onChange} />
        )}
      </div>
    </Card>
  );
}

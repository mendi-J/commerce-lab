"use client";

import { useState } from "react";
import { ChevronDown, CreditCard, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Badge } from "@/components/ui/misc";
import { formatNaira, type FieldErrors } from "@/lib/client";
import { TEST_CARDS, cardBrand, luhnValid } from "@/lib/payment-sim";

export type CardInput = { cardholderName: string; cardNumber: string; expiry: string; cvv: string };

const spaced = (digits: string) => digits.replace(/(\d{4})(?=\d)/g, "$1 ");

function validate(c: CardInput): FieldErrors {
  const e: FieldErrors = {};
  const num = c.cardNumber.replace(/\s+/g, "");
  if (c.cardholderName.trim().length < 3) e.cardholderName = "Enter the name on the card";
  if (!/^\d{12,19}$/.test(num)) e.cardNumber = "Card number must be 12-19 digits";
  else if (!luhnValid(num)) e.cardNumber = "This card number is invalid";
  const m = /^(0[1-9]|1[0-2])\/(\d{2})$/.exec(c.expiry.trim());
  if (!m) e.expiry = "Use MM/YY";
  else if (new Date(2000 + Number(m[2]), Number(m[1]), 1).getTime() <= Date.now()) e.expiry = "This card has expired";
  if (!/^\d{3,4}$/.test(c.cvv.trim())) e.cvv = "CVV must be 3 or 4 digits";
  return e;
}

/** Simulated card entry. Card data goes only to the CommerceLab sandbox gateway and is never stored. */
export function CardForm({ amount, onSubmit, submitting, serverErrors = {}, disabled }: { amount: number; onSubmit: (card: CardInput) => void; submitting?: boolean; serverErrors?: FieldErrors; disabled?: boolean }) {
  const [card, setCard] = useState<CardInput>({ cardholderName: "", cardNumber: "", expiry: "", cvv: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [showTest, setShowTest] = useState(false);
  const all = { ...serverErrors, ...errors };
  const brand = cardBrand(card.cardNumber.replace(/\s+/g, ""));

  const set = (k: keyof CardInput, v: string) => {
    setCard((c) => ({ ...c, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: "" }));
  };
  const nextYear = String((new Date().getFullYear() + 2) % 100).padStart(2, "0");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validate(card);
    setErrors(v);
    if (Object.values(v).some(Boolean)) return;
    onSubmit({ ...card, cardNumber: card.cardNumber.replace(/\s+/g, ""), expiry: card.expiry.trim(), cvv: card.cvv.trim() });
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-4" data-testid="card-form">
      <Input label="Name on card" autoComplete="cc-name" value={card.cardholderName} onChange={(e) => set("cardholderName", e.target.value)} error={all.cardholderName} data-testid="card-name" required />
      <div className="relative">
        <Input
          label="Card number"
          inputMode="numeric"
          autoComplete="cc-number"
          placeholder="1234 5678 9012 3456"
          value={card.cardNumber}
          onChange={(e) => set("cardNumber", spaced(e.target.value.replace(/\D/g, "").slice(0, 19)))}
          error={all.cardNumber}
          data-testid="card-number"
          required
        />
        {card.cardNumber.length >= 2 && brand !== "Card" && (
          <Badge tone="slate" className="absolute right-2 top-[34px]">
            {brand}
          </Badge>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Input
          label="Expiry (MM/YY)"
          inputMode="numeric"
          autoComplete="cc-exp"
          placeholder="MM/YY"
          value={card.expiry}
          onChange={(e) => {
            const d = e.target.value.replace(/\D/g, "").slice(0, 4);
            set("expiry", d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d);
          }}
          error={all.expiry}
          data-testid="card-expiry"
          required
        />
        <Input label="CVV" type="password" inputMode="numeric" autoComplete="cc-csc" placeholder="123" value={card.cvv} onChange={(e) => set("cvv", e.target.value.replace(/\D/g, "").slice(0, 4))} error={all.cvv} data-testid="card-cvv" required />
      </div>
      <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={disabled} data-testid="card-submit">
        <Lock className="h-4 w-4" /> {submitting ? "Processing…" : `Pay ${formatNaira(amount)}`}
      </Button>

      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50">
        <button type="button" onClick={() => setShowTest((s) => !s)} aria-expanded={showTest} className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium text-slate-700" data-testid="test-cards-toggle">
          <span className="inline-flex items-center gap-2">
            <CreditCard className="h-4 w-4" /> Sandbox test cards
          </span>
          <ChevronDown className={`h-4 w-4 transition-transform ${showTest ? "rotate-180" : ""}`} />
        </button>
        {showTest && (
          <div className="border-t border-slate-200 px-3 py-2">
            <p className="mb-2 text-xs text-slate-500">Click a card to fill the form. Use any future expiry and any 3-digit CVV. Other valid numbers are rejected as unrecognised cards.</p>
            <ul className="divide-y divide-slate-200 text-sm">
              {TEST_CARDS.map((t) => (
                <li key={t.number}>
                  <button
                    type="button"
                    className="flex w-full items-center justify-between gap-3 py-1.5 text-left hover:text-brand-700"
                    onClick={() => {
                      setCard((c) => ({ cardholderName: c.cardholderName || "Ada Okafor", cardNumber: spaced(t.number), expiry: c.expiry || `12/${nextYear}`, cvv: c.cvv || "123" }));
                      setErrors({});
                    }}
                    data-testid={`test-card-${t.number}`}
                  >
                    <span className="font-mono text-xs">{spaced(t.number)}</span>
                    <span className="text-xs text-slate-600">
                      {t.brand} · {t.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </form>
  );
}

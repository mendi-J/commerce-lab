import { Check } from "lucide-react";
import { cn } from "@/lib/cn";

const STEPS = [
  { key: "cart", label: "Cart" },
  { key: "details", label: "Delivery & review" },
  { key: "pay", label: "Payment" },
  { key: "done", label: "Confirmation" },
] as const;

/** Progress indicator across the purchase journey. */
export function CheckoutSteps({ current }: { current: (typeof STEPS)[number]["key"] }) {
  const idx = STEPS.findIndex((s) => s.key === current);
  return (
    <nav aria-label="Checkout progress">
      <ol className="flex items-center gap-2 overflow-x-auto text-sm">
        {STEPS.map((s, i) => (
          <li key={s.key} className="flex items-center gap-2 whitespace-nowrap">
            <span
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold",
                i < idx ? "bg-brand-600 text-white" : i === idx ? "bg-brand-100 text-brand-800 ring-2 ring-brand-600" : "bg-slate-100 text-slate-500",
              )}
              aria-hidden
            >
              {i < idx ? <Check className="h-3.5 w-3.5" /> : i + 1}
            </span>
            <span className={cn(i === idx ? "font-medium text-slate-900" : "text-slate-500")} aria-current={i === idx ? "step" : undefined}>
              {s.label}
            </span>
            {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-slate-300 sm:w-10" aria-hidden />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

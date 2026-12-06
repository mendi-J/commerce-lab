import { formatNaira } from "@/lib/format";
import { cn } from "@/lib/cn";

type TotalsInput = {
  subtotal: number;
  discount: number;
  deliveryFee: number;
  tax: number;
  total: number;
  vatRate?: number;
  freeDeliveryApplied?: boolean;
};

/** Price breakdown shared by cart, checkout, confirmation and order detail. */
export function TotalsBreakdown({
  totals,
  discountCode,
  deliveryLabel = "Delivery",
  deliveryPending,
  className,
}: {
  totals: TotalsInput;
  discountCode?: string | null;
  deliveryLabel?: string;
  /** Show "Calculated at checkout" instead of a delivery figure. */
  deliveryPending?: boolean;
  className?: string;
}) {
  return (
    <dl className={cn("space-y-2 text-sm", className)} data-testid="totals">
      <Row label="Subtotal" value={formatNaira(totals.subtotal)} testId="totals-subtotal" />
      {totals.discount > 0 && (
        <Row label={`Discount${discountCode ? ` (${discountCode})` : ""}`} value={`− ${formatNaira(totals.discount)}`} valueClass="text-emerald-700" testId="totals-discount" />
      )}
      <Row
        label={deliveryLabel}
        value={deliveryPending ? "Calculated at checkout" : totals.deliveryFee === 0 ? "Free" : formatNaira(totals.deliveryFee)}
        valueClass={!deliveryPending && totals.deliveryFee === 0 ? "text-emerald-700" : deliveryPending ? "text-slate-500" : undefined}
        testId="totals-delivery"
      />
      <Row label={`VAT (${totals.vatRate ?? 7.5}%)`} value={formatNaira(totals.tax)} testId="totals-tax" />
      <div className="flex items-baseline justify-between border-t border-slate-200 pt-3">
        <dt className="text-base font-semibold text-slate-900">Total</dt>
        <dd className="text-lg font-semibold text-slate-900" data-testid="totals-total">
          {formatNaira(deliveryPending ? totals.total - totals.deliveryFee : totals.total)}
        </dd>
      </div>
    </dl>
  );
}

function Row({ label, value, valueClass, testId }: { label: string; value: string; valueClass?: string; testId?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className="text-slate-600">{label}</dt>
      <dd className={cn("font-medium text-slate-900", valueClass)} data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

const formatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  maximumFractionDigits: 0,
});

/** Amounts are whole Naira. */
export function formatNaira(amount: number | null | undefined): string {
  return formatter.format(Math.round(amount ?? 0));
}

export function roundNaira(value: number): number {
  return Math.round(value);
}

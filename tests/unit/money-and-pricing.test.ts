import { describe, expect, it } from "vitest";
import { computeTotals, discountAmount, type PricedLine } from "@/server/pricing";
import { itemRefundAmount } from "@/server/refunds";
import { DEFAULT_SETTINGS } from "@/lib/settings";
import { formatNaira } from "@/lib/money";

const lines: PricedLine[] = [
  { productId: "p1", categoryId: "phones", unitPrice: 100_000, quantity: 1 },
  { productId: "p2", categoryId: "audio", unitPrice: 20_000, quantity: 2 },
];
const delivery = DEFAULT_SETTINGS.delivery;

describe("discountAmount", () => {
  const base = { scope: "ORDER" as const, productId: null, categoryId: null, maxDiscount: null };
  it("applies a percentage to the whole order", () => {
    expect(discountAmount({ ...base, type: "PERCENTAGE", value: 10 }, lines).amount).toBe(14_000);
  });
  it("caps percentage discounts at maxDiscount", () => {
    expect(discountAmount({ ...base, type: "PERCENTAGE", value: 50, maxDiscount: 10_000 }, lines).amount).toBe(10_000);
  });
  it("applies a fixed amount but never more than the eligible subtotal", () => {
    expect(discountAmount({ ...base, type: "FIXED", value: 5_000 }, lines).amount).toBe(5_000);
    expect(discountAmount({ ...base, type: "FIXED", value: 1_000_000 }, lines).amount).toBe(140_000);
  });
  it("restricts product-scoped discounts to that product", () => {
    const r = discountAmount({ ...base, scope: "PRODUCT", productId: "p2", type: "PERCENTAGE", value: 50 }, lines);
    expect(r).toEqual({ amount: 20_000, eligibleSubtotal: 40_000 });
  });
  it("restricts category-scoped discounts to that category", () => {
    const r = discountAmount({ ...base, scope: "CATEGORY", categoryId: "phones", type: "PERCENTAGE", value: 15 }, lines);
    expect(r).toEqual({ amount: 15_000, eligibleSubtotal: 100_000 });
  });
  it("gives nothing when no line is eligible", () => {
    expect(discountAmount({ ...base, scope: "CATEGORY", categoryId: "groceries", type: "FIXED", value: 2_000 }, lines).amount).toBe(0);
  });
});

describe("computeTotals", () => {
  it("adds VAT on discounted goods and charges delivery", () => {
    const t = computeTotals({ lines, discount: 10_000, deliveryMethod: "EXPRESS", delivery, vatRate: 7.5 });
    expect(t.subtotal).toBe(140_000);
    expect(t.tax).toBe(9_750);
    expect(t.deliveryFee).toBe(delivery.EXPRESS.fee);
    expect(t.total).toBe(140_000 - 10_000 + delivery.EXPRESS.fee + 9_750);
  });
  it("waives standard delivery above the free-delivery threshold", () => {
    const big: PricedLine[] = [{ productId: "x", categoryId: "c", unitPrice: delivery.freeDeliveryThreshold, quantity: 1 }];
    const t = computeTotals({ lines: big, discount: 0, deliveryMethod: "STANDARD", delivery, vatRate: 7.5 });
    expect(t.freeDeliveryApplied).toBe(true);
    expect(t.deliveryFee).toBe(0);
  });
  it("does not waive express delivery", () => {
    const big: PricedLine[] = [{ productId: "x", categoryId: "c", unitPrice: delivery.freeDeliveryThreshold * 2, quantity: 1 }];
    expect(computeTotals({ lines: big, discount: 0, deliveryMethod: "EXPRESS", delivery, vatRate: 7.5 }).deliveryFee).toBe(delivery.EXPRESS.fee);
  });
  it("charges nothing for pickup and nothing at all for an empty cart", () => {
    expect(computeTotals({ lines, discount: 0, deliveryMethod: "PICKUP", delivery, vatRate: 7.5 }).deliveryFee).toBe(0);
    expect(computeTotals({ lines: [], discount: 0, deliveryMethod: "EXPRESS", delivery, vatRate: 7.5 }).total).toBe(0);
  });
  it("never lets a discount exceed the subtotal", () => {
    const t = computeTotals({ lines, discount: 999_999, deliveryMethod: "PICKUP", delivery, vatRate: 7.5 });
    expect(t.discount).toBe(140_000);
    expect(t.tax).toBe(0);
    expect(t.total).toBe(0);
  });
});

describe("itemRefundAmount", () => {
  it("refunds a line's share of discounted goods plus VAT", () => {
    // subtotal 140k, discount 14k, tax 9,450 → refundable goods 135,450; a 40k line is 2/7 of it.
    expect(itemRefundAmount({ subtotal: 140_000, discountAmount: 14_000, tax: 9_450 }, 40_000)).toBe(38_700);
  });
  it("returns 0 for an empty order", () => {
    expect(itemRefundAmount({ subtotal: 0, discountAmount: 0, tax: 0 }, 0)).toBe(0);
  });
  it("sums back to the full goods refund when every line is refunded", () => {
    const order = { subtotal: 140_000, discountAmount: 14_000, tax: 9_450 };
    expect(itemRefundAmount(order, 100_000) + itemRefundAmount(order, 40_000)).toBe(135_450);
  });
});

describe("formatNaira", () => {
  it("formats whole naira with the naira sign", () => {
    expect(formatNaira(1234567)).toMatch(/₦\s?1,234,567/);
    expect(formatNaira(null)).toMatch(/₦\s?0/);
  });
});

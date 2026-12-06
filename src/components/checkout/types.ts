/** Client-side shapes of the REST API payloads used by cart, checkout and payment UI (dates arrive as ISO strings). */

export type PaymentMethod = "CARD" | "BANK_TRANSFER" | "USSD" | "WALLET";
export type DeliveryMethod = "STANDARD" | "EXPRESS" | "PICKUP";
export type PaymentStatus = "INITIATED" | "PENDING" | "PROCESSING" | "SUCCESSFUL" | "FAILED" | "CANCELLED" | "REVERSED" | "REFUNDED";

export type Totals = { subtotal: number; discount: number; deliveryFee: number; tax: number; total: number; vatRate: number; freeDeliveryApplied: boolean };

export type CartItem = {
  id: string;
  productId: string;
  categoryId: string;
  name: string;
  slug: string;
  brand: string;
  sku: string;
  image: string | null;
  unitPrice: number;
  originalPrice: number;
  quantity: number;
  lineTotal: number;
  savedForLater: boolean;
  availability: { state: "OK" | "UNAVAILABLE" | "OUT_OF_STOCK" | "INSUFFICIENT_STOCK"; available: number; maxQuantity: number; message: string | null };
};

export type CartView = {
  id: string | null;
  items: CartItem[];
  savedItems: CartItem[];
  itemCount: number;
  discountCode: string | null;
  discount: { code: string; amount: number; ok: boolean; reason?: string; description?: string } | null;
  totals: Totals;
  deliveryMethod: DeliveryMethod;
  freeDeliveryThreshold: number;
  issues: string[];
  canCheckout: boolean;
};

export type DeliveryOption = { method: DeliveryMethod; enabled: boolean; fee: number; minDays: number; maxDays: number; label?: string; pickupLocation?: string };

export type Address = {
  id: string;
  recipientName: string;
  phone: string;
  street: string;
  city: string;
  state: string;
  country: string;
  postalCode: string | null;
  addressType: "HOME" | "WORK" | "OTHER";
  isDefault: boolean;
};

export type CheckoutPreview = {
  items: CartItem[];
  address: Record<string, string | null> | null;
  deliveryMethod: DeliveryMethod;
  deliveryOption: DeliveryOption;
  estimatedDelivery: string;
  discount: { id: string; code: string; amount: number } | null;
  discountError: string | null;
  totals: Totals;
  wallet: { balance: number; sufficient: boolean } | null;
};

export type PaymentMetadata = {
  card?: { brand: string; last4: string; expiry: string; cardholderName: string };
  bankName?: string;
  accountName?: string;
  accountNumber?: string;
  expiresAt?: string;
  bankCode?: string;
  ussdCode?: string;
  confirmAt?: string;
  resolveAt?: string;
  customerConfirmedAt?: string;
  [k: string]: unknown;
};

export type Payment = {
  id: string;
  reference: string;
  orderId: string | null;
  purpose: "ORDER" | "WALLET_FUNDING";
  method: PaymentMethod;
  status: PaymentStatus;
  amount: number;
  refundedAmount: number;
  metadata: PaymentMetadata;
  failureCode: string | null;
  failureReason: string | null;
  retryOfId: string | null;
  expiresAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

export const ACTIVE_PAYMENT: PaymentStatus[] = ["INITIATED", "PENDING", "PROCESSING"];

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  CARD: "Card",
  BANK_TRANSFER: "Bank transfer",
  USSD: "USSD",
  WALLET: "Wallet",
};

export const DELIVERY_LABELS: Record<DeliveryMethod, string> = {
  STANDARD: "Standard delivery",
  EXPRESS: "Express delivery",
  PICKUP: "Store pickup",
};

/** Short human description of how a payment was made, e.g. "Visa •••• 1111". */
export function paymentMethodDetail(p: Pick<Payment, "method" | "metadata">) {
  const m = p.metadata ?? {};
  if (p.method === "CARD" && m.card) return `${m.card.brand} •••• ${m.card.last4}`;
  if (p.method === "BANK_TRANSFER" && m.bankName) return `Transfer to ${m.bankName}`;
  if (p.method === "USSD" && m.bankName) return `USSD · ${m.bankName}`;
  return METHOD_LABELS[p.method];
}

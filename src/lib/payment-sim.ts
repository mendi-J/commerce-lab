/**
 * Simulated payment gateway catalogue. Shared by the server engine and the checkout UI so the
 * documented test values and the behaviour can never drift apart. No real payments are made.
 */

export type CardOutcome =
  | "SUCCESS"
  | "DECLINED"
  | "INSUFFICIENT_FUNDS"
  | "EXPIRED_CARD"
  | "NETWORK_TIMEOUT"
  | "GATEWAY_UNAVAILABLE"
  | "PROCESSING_TIMEOUT"
  | "INVALID_CARD";

export const TEST_CARDS: { number: string; brand: string; outcome: CardOutcome; label: string }[] = [
  { number: "4111111111111111", brand: "Visa", outcome: "SUCCESS", label: "Successful payment" },
  { number: "5555555555554444", brand: "Mastercard", outcome: "SUCCESS", label: "Successful payment" },
  { number: "5060990580000006", brand: "Verve", outcome: "SUCCESS", label: "Successful payment" },
  { number: "4000000000000002", brand: "Visa", outcome: "DECLINED", label: "Declined by issuer" },
  { number: "4000000000009995", brand: "Visa", outcome: "INSUFFICIENT_FUNDS", label: "Insufficient funds" },
  { number: "4000000000000069", brand: "Visa", outcome: "EXPIRED_CARD", label: "Expired card (issuer)" },
  { number: "4000000000000101", brand: "Visa", outcome: "NETWORK_TIMEOUT", label: "Network timeout" },
  { number: "4000000000000119", brand: "Visa", outcome: "GATEWAY_UNAVAILABLE", label: "Gateway unavailable" },
  { number: "4000000000000127", brand: "Visa", outcome: "PROCESSING_TIMEOUT", label: "Processing timeout (resolves via reconciliation)" },
];

/** Any other Luhn-valid number is treated by the simulated issuer as an unknown (invalid) card. */
export const UNKNOWN_CARD_OUTCOME: CardOutcome = "INVALID_CARD";

export const CARD_FAILURES: Record<Exclude<CardOutcome, "SUCCESS" | "PROCESSING_TIMEOUT">, { reason: string; retryable: boolean }> = {
  DECLINED: { reason: "Transaction declined by the card issuer (do not honour)", retryable: true },
  INSUFFICIENT_FUNDS: { reason: "Insufficient funds on the card", retryable: true },
  EXPIRED_CARD: { reason: "The card has expired", retryable: true },
  NETWORK_TIMEOUT: { reason: "The network timed out while contacting the card issuer. No money was taken.", retryable: true },
  GATEWAY_UNAVAILABLE: { reason: "The payment gateway is temporarily unavailable", retryable: true },
  INVALID_CARD: { reason: "Card not recognised by the issuer", retryable: true },
};

export const USSD_BANKS = [
  { code: "GTB", name: "GTBank", prefix: "*737" },
  { code: "ACCESS", name: "Access Bank", prefix: "*901" },
  { code: "ZENITH", name: "Zenith Bank", prefix: "*966" },
  { code: "UBA", name: "UBA", prefix: "*919" },
  { code: "FIRST", name: "First Bank", prefix: "*894" },
] as const;

/** Simulated USSD confirmation PINs. Never stored. */
export const USSD_PINS: { pin: string; outcome: "SUCCESS" | "FAILED" | "TIMEOUT" | "INSUFFICIENT_FUNDS"; label: string }[] = [
  { pin: "1234", outcome: "SUCCESS", label: "Successful payment" },
  { pin: "0000", outcome: "FAILED", label: "Declined by bank" },
  { pin: "1111", outcome: "TIMEOUT", label: "Session timed out" },
  { pin: "2222", outcome: "INSUFFICIENT_FUNDS", label: "Insufficient funds" },
];

export const TRANSFER_OUTCOMES = [
  { key: "success", label: "Transfer received" },
  { key: "pending", label: "Transfer pending" },
  { key: "delayed", label: "Delayed confirmation (~20s)" },
  { key: "failed", label: "Transfer failed" },
  { key: "expired", label: "Let the account expire" },
  { key: "duplicate", label: "Duplicate transfer notification" },
] as const;
export type TransferOutcome = (typeof TRANSFER_OUTCOMES)[number]["key"];

export function luhnValid(num: string) {
  if (!/^\d{12,19}$/.test(num)) return false;
  let sum = 0;
  let alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
}

export function cardBrand(num: string) {
  if (/^4/.test(num)) return "Visa";
  if (/^(5[1-5]|2[2-7])/.test(num)) return "Mastercard";
  if (/^(506|507|650)/.test(num)) return "Verve";
  return "Card";
}

export function cardOutcome(num: string): CardOutcome {
  return TEST_CARDS.find((c) => c.number === num)?.outcome ?? UNKNOWN_CARD_OUTCOME;
}

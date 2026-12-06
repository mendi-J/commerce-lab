import { randomBytes, randomInt } from "crypto";

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function randomCode(length: number): string {
  let out = "";
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

function datePart(d = new Date()) {
  return d.toISOString().slice(2, 10).replace(/-/g, "");
}

export const newOrderRef = () => `CL-${datePart()}-${randomCode(6)}`;
export const newPaymentRef = () => `TXN-${datePart()}-${randomCode(10)}`;
export const newRefundRef = () => `RFD-${datePart()}-${randomCode(6)}`;
export const newTicketRef = () => `TCK-${randomCode(8)}`;
export const newWalletTxRef = () => `WTX-${datePart()}-${randomCode(10)}`;
export const newScenarioRef = () => `TLAB-${datePart()}-${randomCode(8)}`;
export const newRequestId = () => `req_${randomBytes(8).toString("hex")}`;
export const numericCode = (digits = 6) =>
  Array.from({ length: digits }, () => randomInt(10)).join("");

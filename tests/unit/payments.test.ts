import { describe, expect, it } from "vitest";
import { PAYMENT_TRANSITIONS, canTransition, isTerminal } from "@/server/payments";
import { TEST_CARDS, cardBrand, cardOutcome, luhnValid } from "@/lib/payment-sim";

describe("payment state machine", () => {
  it("only lets successful payments be refunded or reversed", () => {
    expect(canTransition("SUCCESSFUL", "REFUNDED")).toBe(true);
    expect(canTransition("SUCCESSFUL", "REVERSED")).toBe(true);
    expect(canTransition("SUCCESSFUL", "FAILED")).toBe(false);
    expect(canTransition("FAILED", "REFUNDED")).toBe(false);
  });
  it("never leaves a terminal state", () => {
    for (const s of ["FAILED", "CANCELLED", "REVERSED", "REFUNDED"] as const) {
      expect(isTerminal(s)).toBe(true);
      expect(PAYMENT_TRANSITIONS[s]).toEqual([]);
    }
  });
  it("cannot go back to INITIATED from anywhere", () => {
    for (const to of Object.values(PAYMENT_TRANSITIONS)) expect(to).not.toContain("INITIATED");
  });
  it("lets processing payments only resolve", () => {
    expect(PAYMENT_TRANSITIONS.PROCESSING.sort()).toEqual(["FAILED", "SUCCESSFUL"]);
  });
});

describe("simulated card gateway", () => {
  it("documents only Luhn-valid test cards", () => {
    for (const c of TEST_CARDS) expect(luhnValid(c.number), c.number).toBe(true);
  });
  it("maps test cards to outcomes and unknown cards to INVALID_CARD", () => {
    expect(cardOutcome("4111111111111111")).toBe("SUCCESS");
    expect(cardOutcome("4000000000000002")).toBe("DECLINED");
    expect(cardOutcome("4000000000000127")).toBe("PROCESSING_TIMEOUT");
    expect(cardOutcome("4242424242424242")).toBe("INVALID_CARD");
  });
  it("rejects malformed numbers", () => {
    expect(luhnValid("4111111111111112")).toBe(false);
    expect(luhnValid("4111")).toBe(false);
    expect(luhnValid("abcd")).toBe(false);
  });
  it("detects card brands", () => {
    expect(cardBrand("4111111111111111")).toBe("Visa");
    expect(cardBrand("5555555555554444")).toBe("Mastercard");
    expect(cardBrand("5060990580000006")).toBe("Verve");
  });
});

"use client";

import { useEffect } from "react";

export const CHECKOUT_DRAFT_KEY = "cl_checkout_draft";

/** Removes the saved checkout progress once an order is complete. */
export function ClearCheckoutDraft() {
  useEffect(() => {
    try {
      localStorage.removeItem(CHECKOUT_DRAFT_KEY);
    } catch {
      // Storage may be unavailable (private mode); nothing to clear.
    }
  }, []);
  return null;
}

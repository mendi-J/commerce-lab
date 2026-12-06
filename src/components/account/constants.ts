/**
 * Client-safe copies of server constants (the server modules import Prisma, so they can't be
 * bundled into client components). Keep these in sync with src/server/account.ts,
 * src/server/notifications.ts and src/server/support.ts.
 */

export const NIGERIAN_STATES = [
  "Abia", "Adamawa", "Akwa Ibom", "Anambra", "Bauchi", "Bayelsa", "Benue", "Borno", "Cross River", "Delta",
  "Ebonyi", "Edo", "Ekiti", "Enugu", "FCT", "Gombe", "Imo", "Jigawa", "Kaduna", "Kano", "Katsina", "Kebbi",
  "Kogi", "Kwara", "Lagos", "Nasarawa", "Niger", "Ogun", "Ondo", "Osun", "Oyo", "Plateau", "Rivers", "Sokoto",
  "Taraba", "Yobe", "Zamfara",
];

export type NotificationCategoryKey = "security" | "account" | "orders" | "payments" | "refunds" | "support" | "promotions";
export type NotificationPrefs = Record<NotificationCategoryKey, { inApp: boolean; email: boolean }>;

export const NOTIFICATION_CATEGORIES: { key: NotificationCategoryKey; label: string; description: string; locked?: boolean }[] = [
  { key: "security", label: "Security alerts", description: "Sign-ins and password changes", locked: true },
  { key: "account", label: "Account updates", description: "Registration, verification and profile changes" },
  { key: "orders", label: "Orders & delivery", description: "Order confirmation, shipping and delivery" },
  { key: "payments", label: "Payments", description: "Successful, failed and pending payments" },
  { key: "refunds", label: "Refunds", description: "Refund requests and outcomes" },
  { key: "support", label: "Support", description: "Replies and updates on your tickets" },
  { key: "promotions", label: "Promotions", description: "Deals, discount codes and announcements" },
];

export const TICKET_CATEGORY_LABELS: Record<string, string> = {
  ACCOUNT_LOGIN: "Account and login",
  PAYMENT: "Payment issues",
  ORDER: "Order issues",
  DELIVERY: "Delivery issues",
  REFUND: "Refund requests",
  PRODUCT_COMPLAINT: "Product complaints",
  TECHNICAL: "Technical issues",
  GENERAL: "General enquiries",
};

export const ATTACHMENT_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif", "application/pdf", "text/plain"];
export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;

export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/webp", "image/gif"];
export const AVATAR_MAX_BYTES = 400 * 1024;

export const GENDERS = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "non_binary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export const BUDGETS = [
  { value: "under_50k", label: "Under ₦50,000" },
  { value: "50k_200k", label: "₦50,000 – ₦200,000" },
  { value: "200k_500k", label: "₦200,000 – ₦500,000" },
  { value: "over_500k", label: "Over ₦500,000" },
];
export const FREQUENCIES = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "occasionally", label: "Occasionally" },
];
export const INTERESTS = [
  { value: "deals", label: "Deals & discounts" },
  { value: "new_arrivals", label: "New arrivals" },
  { value: "premium_brands", label: "Premium brands" },
  { value: "eco_friendly", label: "Eco-friendly products" },
  { value: "fast_delivery", label: "Fast delivery" },
];

const ACTION_LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.logout": "Signed out",
  "auth.register": "Created account",
  "auth.verify_email": "Verified email address",
  "auth.password_reset_requested": "Requested a password reset",
  "auth.password_reset": "Reset password",
  "account.password_changed": "Changed password",
  "account.profile_updated": "Updated profile",
  "account.avatar_updated": "Updated profile photo",
  "account.phone_updated": "Changed phone number",
  "account.email_changed": "Changed email address",
  "account.deactivation_requested": "Requested account deactivation",
  "onboarding.step_completed": "Completed an onboarding step",
  "onboarding.step_skipped": "Skipped an onboarding step",
  "onboarding.completed": "Finished onboarding",
  "cart.item_added": "Added an item to cart",
  "cart.item_updated": "Updated cart item",
  "cart.item_removed": "Removed an item from cart",
  "order.created": "Placed an order",
  "order.cancelled": "Cancelled an order",
  "order.cancellation_requested": "Requested order cancellation",
  "payment.initiated": "Started a payment",
  "payment.retried": "Retried a payment",
  "payment.status_changed": "Payment status changed",
  "refund.requested": "Requested a refund",
  "review.created": "Wrote a review",
  "review.updated": "Edited a review",
  "review.reported": "Reported a review",
  "support.ticket_created": "Opened a support ticket",
  "support.customer_replied": "Replied to a support ticket",
  "support.ticket_reopened": "Reopened a support ticket",
  "support.ticket_rated": "Rated a support ticket",
  "wallet.funded": "Funded wallet",
};

export function actionLabel(action: string) {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  const [, verb = action] = action.split(".");
  const s = verb.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** "Chrome on macOS" style summary of a user-agent string. */
export function deviceSummary(ua?: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : /node|undici|curl/i.test(ua) ? "API client" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

/** Only allow same-site relative redirects. */
export function safeNext(next: string | null | undefined, fallback = "/") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.startsWith("/\\")) return fallback;
  return next;
}

export const formatBytes = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

import "server-only";
/**
 * OpenAPI 3.1 description of the CommerceLab REST API (v1). The same document drives /api/openapi.json and
 * the human-readable /api-docs page. Web, Android and iOS clients share this API.
 */

type Access = "public" | "optional" | "user" | "customer" | `perm:${string}`;
type Endpoint = {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  access: Access;
  summary: string;
  body?: Record<string, string>;
  query?: Record<string, string>;
  notes?: string;
};
export type ApiGroup = { tag: string; description: string; endpoints: Endpoint[] };

export const API_GROUPS: ApiGroup[] = [
  {
    tag: "System",
    description: "Health and documentation.",
    endpoints: [
      { method: "GET", path: "/api/health", access: "public", summary: "Liveness and database connectivity (503 when the database is down)" },
      { method: "GET", path: "/api/openapi.json", access: "public", summary: "This OpenAPI document" },
    ],
  },
  {
    tag: "Auth",
    description: "Registration, sign-in and password recovery. Browsers receive an httpOnly session cookie; mobile clients send `x-client-type: mobile` to receive a bearer token instead.",
    endpoints: [
      { method: "POST", path: "/api/v1/auth/register", access: "public", summary: "Create a customer account and sign in", body: { firstName: "string", lastName: "string", email: "string", phone: "Nigerian phone, e.g. 08012345678", password: "8+ chars, upper, lower, digit, symbol", confirmPassword: "string", acceptTerms: "true" }, notes: "Rate limited: 10 per 10 min per IP. Returns 409 EMAIL_TAKEN for duplicates." },
      { method: "POST", path: "/api/v1/auth/login", access: "public", summary: "Sign in", body: { email: "string", password: "string", rememberMe: "boolean", portal: '"admin" to restrict to staff' }, notes: "Locks the account for 15 minutes after 5 failed attempts (423 ACCOUNT_LOCKED)." },
      { method: "POST", path: "/api/v1/auth/logout", access: "optional", summary: "Revoke the current session" },
      { method: "GET", path: "/api/v1/auth/session", access: "optional", summary: "Current user and session expiry (null when signed out)" },
      { method: "POST", path: "/api/v1/auth/verify-email", access: "user", summary: "Verify email with the 6-digit code", body: { code: "6 digits" } },
      { method: "POST", path: "/api/v1/auth/verify-email/resend", access: "user", summary: "Send a new verification code" },
      { method: "POST", path: "/api/v1/auth/forgot-password", access: "public", summary: "Email a password reset link (always responds the same way)", body: { email: "string" } },
      { method: "POST", path: "/api/v1/auth/reset-password", access: "public", summary: "Set a new password with a reset token; signs out all sessions", body: { token: "string", password: "string", confirmPassword: "string" } },
      { method: "POST", path: "/api/v1/auth/change-password", access: "user", summary: "Change password (other sessions are revoked)", body: { currentPassword: "string", newPassword: "string", confirmPassword: "string" } },
    ],
  },
  {
    tag: "Account",
    description: "Profile, addresses, preferences, security and onboarding.",
    endpoints: [
      { method: "GET", path: "/api/v1/account", access: "user", summary: "Profile, onboarding state and verification flags" },
      { method: "PATCH", path: "/api/v1/account", access: "user", summary: "Update personal information", body: { firstName: "string", lastName: "string", dateOfBirth: "YYYY-MM-DD", gender: "female | male | non_binary | prefer_not_to_say", bio: "string" } },
      { method: "POST", path: "/api/v1/account/avatar", access: "user", summary: "Upload a profile picture (multipart `file`, image ≤ 400 KB)" },
      { method: "DELETE", path: "/api/v1/account/avatar", access: "user", summary: "Remove the profile picture" },
      { method: "POST", path: "/api/v1/account/email", access: "user", summary: "Start an email change (sends a code to the new address)", body: { newEmail: "string", password: "string" } },
      { method: "POST", path: "/api/v1/account/email/confirm", access: "user", summary: "Confirm the email change", body: { code: "6 digits" } },
      { method: "POST", path: "/api/v1/account/phone", access: "user", summary: "Update phone number and send a verification code", body: { phone: "string" } },
      { method: "POST", path: "/api/v1/account/phone/verify", access: "user", summary: "Verify the phone number", body: { code: "6 digits" } },
      { method: "GET", path: "/api/v1/account/notification-preferences", access: "user", summary: "Notification preferences by category" },
      { method: "PUT", path: "/api/v1/account/notification-preferences", access: "user", summary: "Update notification preferences", body: { "<category>": "{ inApp: boolean, email: boolean }" } },
      { method: "GET", path: "/api/v1/account/activity", access: "user", summary: "Account activity log and active sessions", query: { page: "number", pageSize: "number" } },
      { method: "DELETE", path: "/api/v1/account/sessions/{id}", access: "user", summary: "Sign out another device" },
      { method: "POST", path: "/api/v1/account/deactivation", access: "customer", summary: "Request account deactivation", body: { reason: "string" } },
      { method: "DELETE", path: "/api/v1/account/deactivation", access: "customer", summary: "Withdraw a deactivation request" },
      { method: "GET", path: "/api/v1/account/addresses", access: "user", summary: "List saved addresses" },
      { method: "POST", path: "/api/v1/account/addresses", access: "user", summary: "Add an address (max 10)", body: { recipientName: "string", phone: "string", street: "string", city: "string", state: "Nigerian state", postalCode: "6 digits, optional", addressType: "HOME | WORK | OTHER", isDefault: "boolean" } },
      { method: "PUT", path: "/api/v1/account/addresses/{id}", access: "user", summary: "Update an address" },
      { method: "DELETE", path: "/api/v1/account/addresses/{id}", access: "user", summary: "Delete an address" },
      { method: "POST", path: "/api/v1/account/addresses/{id}/default", access: "user", summary: "Make an address the default" },
      { method: "GET", path: "/api/v1/onboarding", access: "customer", summary: "Onboarding steps and the step to resume at" },
      { method: "POST", path: "/api/v1/onboarding/steps/{step}", access: "customer", summary: "Submit an onboarding step (2-9); progress is saved" },
      { method: "POST", path: "/api/v1/onboarding/steps/{step}/skip", access: "customer", summary: "Skip an optional step (4-8)" },
    ],
  },
  {
    tag: "Catalogue",
    description: "Products, categories, discovery and reviews.",
    endpoints: [
      { method: "GET", path: "/api/v1/home", access: "public", summary: "Homepage sections: banners, featured, popular, newest, categories" },
      { method: "GET", path: "/api/v1/categories", access: "public", summary: "Active categories with product counts" },
      { method: "GET", path: "/api/v1/products", access: "public", summary: "Search, filter and sort products, with brand facets", query: { q: "search text", category: "slug", brand: "comma-separated", minPrice: "number", maxPrice: "number", minRating: "0-5", inStock: "true|false", featured: "true|false", sort: "relevance | popular | newest | price_asc | price_desc | rating", page: "number", pageSize: "1-100" } },
      { method: "GET", path: "/api/v1/products/{slug}", access: "optional", summary: "Product detail with specifications, stock, rating breakdown and related products" },
      { method: "GET", path: "/api/v1/products/{slug}/reviews", access: "public", summary: "Published reviews", query: { sort: "newest | highest | lowest", rating: "1-5", page: "number" } },
      { method: "POST", path: "/api/v1/products/{slug}/reviews", access: "customer", summary: "Review a product from a delivered order", body: { rating: "1-5", title: "string", body: "string" } },
      { method: "PUT", path: "/api/v1/reviews/{id}", access: "user", summary: "Edit your review (within 30 days)" },
      { method: "POST", path: "/api/v1/reviews/{id}/report", access: "user", summary: "Report a review", body: { reason: "string" } },
    ],
  },
  {
    tag: "Cart",
    description: "Guests get a cart cookie; it merges into the customer's cart on sign-in.",
    endpoints: [
      { method: "GET", path: "/api/v1/cart", access: "optional", summary: "Cart with availability, saved-for-later items and totals" },
      { method: "DELETE", path: "/api/v1/cart", access: "optional", summary: "Empty the cart" },
      { method: "POST", path: "/api/v1/cart/items", access: "optional", summary: "Add a product", body: { productId: "string", quantity: "1-10" } },
      { method: "PATCH", path: "/api/v1/cart/items/{id}", access: "optional", summary: "Change quantity or move to/from saved for later", body: { quantity: "number", savedForLater: "boolean" } },
      { method: "DELETE", path: "/api/v1/cart/items/{id}", access: "optional", summary: "Remove an item" },
      { method: "POST", path: "/api/v1/cart/discount", access: "optional", summary: "Apply a discount code (422 with a reason when not eligible)", body: { code: "string" } },
      { method: "DELETE", path: "/api/v1/cart/discount", access: "optional", summary: "Remove the discount code" },
    ],
  },
  {
    tag: "Checkout",
    description: "Prices are always recalculated on the server. Orders are idempotent per idempotencyKey.",
    endpoints: [
      { method: "GET", path: "/api/v1/delivery-options", access: "public", summary: "Delivery methods with fees, timelines and the pickup location" },
      { method: "POST", path: "/api/v1/checkout/preview", access: "user", summary: "Validate the cart and compute totals", body: { addressId: "string (not needed for PICKUP)", deliveryMethod: "STANDARD | EXPRESS | PICKUP", discountCode: "string", paymentMethod: "CARD | BANK_TRANSFER | USSD | WALLET" } },
      { method: "POST", path: "/api/v1/checkout", access: "user", summary: "Place the order and reserve stock", body: { addressId: "string", deliveryMethod: "string", paymentMethod: "string", idempotencyKey: "uuid", expectedTotal: "total shown to the customer", note: "string" }, notes: "409 PRICE_CHANGED when expectedTotal no longer matches; 422 CART_ITEMS_UNAVAILABLE / INSUFFICIENT_STOCK. Unpaid orders are cancelled after the payment window (default 30 min)." },
    ],
  },
  {
    tag: "Payments",
    description: "Simulated payment gateway. No real money moves. See GET /api/v1/payments/test-values for test cards, USSD PINs and transfer outcomes.",
    endpoints: [
      { method: "GET", path: "/api/v1/payments/test-values", access: "public", summary: "Test cards, USSD banks and PINs, transfer outcomes" },
      { method: "GET", path: "/api/v1/payments", access: "user", summary: "Your transactions", query: { status: "string", method: "string", orderId: "string", page: "number" } },
      { method: "POST", path: "/api/v1/payments", access: "user", summary: "Start a payment for an order (a new attempt after a failure is linked as a retry)", body: { orderId: "string", method: "CARD | BANK_TRANSFER | USSD | WALLET", idempotencyKey: "uuid", bankCode: "USSD only: GTB | ACCESS | ZENITH | UBA | FIRST" } },
      { method: "GET", path: "/api/v1/payments/{ref}", access: "user", summary: "Payment status with attempt history (runs reconciliation first)" },
      { method: "POST", path: "/api/v1/payments/{ref}/card", access: "user", summary: "Submit card details (never stored; only brand and last 4 kept)", body: { cardholderName: "string", cardNumber: "string", expiry: "MM/YY", cvv: "3-4 digits" }, notes: "409 PAYMENT_IN_PROGRESS on a concurrent submit." },
      { method: "POST", path: "/api/v1/payments/{ref}/transfer-simulation", access: "user", summary: "Sandbox bank webhook for a transfer", body: { outcome: "success | pending | delayed | failed | expired | duplicate" } },
      { method: "POST", path: "/api/v1/payments/{ref}/ussd/confirm", access: "user", summary: "Confirm a USSD payment", body: { pin: "4 digits" } },
      { method: "POST", path: "/api/v1/payments/{ref}/cancel", access: "user", summary: "Cancel a pending payment" },
      { method: "GET", path: "/api/v1/wallet", access: "user", summary: "Wallet balance and history", query: { category: "FUNDING | PAYMENT | REFUND | REVERSAL", page: "number" } },
      { method: "POST", path: "/api/v1/wallet/fund", access: "user", summary: "Start a wallet top-up by card or transfer", body: { amount: "100-5,000,000", method: "CARD | BANK_TRANSFER", idempotencyKey: "uuid" } },
    ],
  },
  {
    tag: "Orders",
    description: "Order history, tracking, receipts, cancellations and refunds.",
    endpoints: [
      { method: "GET", path: "/api/v1/orders", access: "user", summary: "Your orders", query: { status: "string", q: "reference or product", page: "number" } },
      { method: "GET", path: "/api/v1/orders/{id}", access: "user", summary: "Order detail with timeline, tracking, payments and refunds" },
      { method: "GET", path: "/api/v1/orders/{id}/receipt", access: "user", summary: "PDF receipt" },
      { method: "POST", path: "/api/v1/orders/{id}/cancel", access: "customer", summary: "Cancel an order (paid orders are refunded in full)", body: { reason: "string" }, notes: "Orders in PROCESSING return 409 CANCELLATION_REQUIRES_APPROVAL; use cancellation-request." },
      { method: "POST", path: "/api/v1/orders/{id}/cancellation-request", access: "customer", summary: "Ask an admin to cancel a processing order", body: { reason: "string" } },
      { method: "POST", path: "/api/v1/orders/{id}/refunds", access: "customer", summary: "Request a refund for the order or one item", body: { reason: "PRODUCT_DAMAGED | WRONG_PRODUCT | NOT_RECEIVED | DUPLICATE_PAYMENT | CUSTOMER_CANCELLATION | QUALITY_ISSUE | OTHER", description: "string", orderItemId: "string, optional", quantity: "number, optional" } },
      { method: "GET", path: "/api/v1/refunds", access: "user", summary: "Your refunds" },
      { method: "GET", path: "/api/v1/refunds/{id}", access: "user", summary: "Refund detail with status history" },
    ],
  },
  {
    tag: "Support",
    description: "Customer tickets; staff use the same endpoints with support permissions.",
    endpoints: [
      { method: "GET", path: "/api/v1/support/tickets", access: "user", summary: "Tickets (customers: their own; staff: the queue)", query: { status: "string | active", assignee: "me | unassigned | all", priority: "string", category: "string", q: "string" } },
      { method: "POST", path: "/api/v1/support/tickets", access: "customer", summary: "Open a ticket (JSON or multipart with up to 3 files)", body: { category: "ACCOUNT_LOGIN | PAYMENT | ORDER | DELIVERY | REFUND | PRODUCT_COMPLAINT | TECHNICAL | GENERAL", subject: "string", description: "string", orderId: "optional", paymentReference: "optional", files: "image/PDF/text ≤ 2 MB each" } },
      { method: "GET", path: "/api/v1/support/tickets/{id}", access: "user", summary: "Ticket conversation (staff also see internal notes and customer context)" },
      { method: "PATCH", path: "/api/v1/support/tickets/{id}", access: "perm:support.write", summary: "Assign, prioritise, escalate, resolve or close", body: { assigneeId: "string", priority: "LOW | MEDIUM | HIGH | URGENT", status: "string", escalationReason: "string", resolutionNote: "string" } },
      { method: "POST", path: "/api/v1/support/tickets/{id}/messages", access: "user", summary: "Reply (staff can add internal notes and set the status)", body: { body: "string", internal: "staff only", setStatus: "IN_PROGRESS | AWAITING_CUSTOMER | RESOLVED" } },
      { method: "POST", path: "/api/v1/support/tickets/{id}/reopen", access: "customer", summary: "Reopen within 14 days of resolution", body: { reason: "string" } },
      { method: "POST", path: "/api/v1/support/tickets/{id}/rating", access: "customer", summary: "Rate the support received", body: { rating: "1-5", comment: "string" } },
      { method: "GET", path: "/api/v1/support/attachments/{id}", access: "user", summary: "Download an attachment" },
      { method: "GET", path: "/api/v1/support/agents", access: "perm:support.read", summary: "Support agents for assignment" },
    ],
  },
  {
    tag: "Notifications",
    description: "In-app notifications.",
    endpoints: [
      { method: "GET", path: "/api/v1/notifications", access: "user", summary: "Notifications with unread count", query: { unread: "true", page: "number" } },
      { method: "POST", path: "/api/v1/notifications/{id}/read", access: "user", summary: "Mark one as read" },
      { method: "POST", path: "/api/v1/notifications/read-all", access: "user", summary: "Mark all as read" },
    ],
  },
  {
    tag: "Admin",
    description: "Administration. Access is checked per permission: ADMIN has all; SUPPORT has support.*, customers.read, orders.read, payments.read and refunds.read.",
    endpoints: [
      { method: "GET", path: "/api/v1/admin/dashboard", access: "perm:dashboard.view", summary: "Dashboard metrics and charts", query: { range: "today | yesterday | 7d | 30d | 90d | custom", from: "YYYY-MM-DD", to: "YYYY-MM-DD" } },
      { method: "GET", path: "/api/v1/admin/overview", access: "perm:support.read", summary: "Support-agent overview" },
      { method: "GET", path: "/api/v1/admin/customers", access: "perm:customers.read", summary: "Customers", query: { q: "string", status: "string", page: "number" } },
      { method: "GET", path: "/api/v1/admin/customers/{id}", access: "perm:customers.read", summary: "Customer profile, orders, payments, tickets and activity" },
      { method: "POST", path: "/api/v1/admin/customers/{id}/status", access: "perm:customers.write", summary: "Suspend, reactivate or approve deactivation" },
      { method: "GET", path: "/api/v1/admin/products", access: "perm:catalog.write", summary: "Products" },
      { method: "POST", path: "/api/v1/admin/products", access: "perm:catalog.write", summary: "Create a product" },
      { method: "GET", path: "/api/v1/admin/products/{id}", access: "perm:catalog.write", summary: "Product for editing" },
      { method: "PUT", path: "/api/v1/admin/products/{id}", access: "perm:catalog.write", summary: "Update a product" },
      { method: "DELETE", path: "/api/v1/admin/products/{id}", access: "perm:catalog.write", summary: "Delete (or archive when it has orders)" },
      { method: "POST", path: "/api/v1/admin/products/{id}/status", access: "perm:catalog.write", summary: "Activate or deactivate" },
      { method: "GET", path: "/api/v1/admin/catalog-options", access: "perm:catalog.write", summary: "Category and product pickers" },
      { method: "GET", path: "/api/v1/admin/categories", access: "perm:catalog.write", summary: "Categories" },
      { method: "POST", path: "/api/v1/admin/categories", access: "perm:catalog.write", summary: "Create a category" },
      { method: "PUT", path: "/api/v1/admin/categories/{id}", access: "perm:catalog.write", summary: "Update a category" },
      { method: "DELETE", path: "/api/v1/admin/categories/{id}", access: "perm:catalog.write", summary: "Delete an empty category" },
      { method: "GET", path: "/api/v1/admin/inventory", access: "perm:inventory.write", summary: "Stock levels and summary" },
      { method: "GET", path: "/api/v1/admin/inventory/movements", access: "perm:inventory.write", summary: "Inventory movement ledger" },
      { method: "POST", path: "/api/v1/admin/inventory/{productId}/adjust", access: "perm:inventory.write", summary: "Stock in, stock out or adjust", body: { type: "STOCK_IN | STOCK_OUT | ADJUSTMENT", quantity: "number", reason: "string" } },
      { method: "PATCH", path: "/api/v1/admin/inventory/{productId}/threshold", access: "perm:inventory.write", summary: "Set the low-stock threshold" },
      { method: "GET", path: "/api/v1/admin/orders", access: "perm:orders.read", summary: "Orders", query: { q: "string", status: "string", paymentStatus: "string", cancellationRequested: "true", from: "date", to: "date" } },
      { method: "GET", path: "/api/v1/admin/orders/{id}", access: "perm:orders.read", summary: "Order detail" },
      { method: "POST", path: "/api/v1/admin/orders/{id}/status", access: "perm:orders.write", summary: "Move an order along (SHIPPED needs courier and tracking number)" },
      { method: "POST", path: "/api/v1/admin/orders/{id}/cancel", access: "perm:orders.write", summary: "Cancel (paid orders are refunded)" },
      { method: "POST", path: "/api/v1/admin/orders/{id}/cancellation-decision", access: "perm:orders.write", summary: "Approve or reject a cancellation request" },
      { method: "GET", path: "/api/v1/admin/payments", access: "perm:payments.read", summary: "Transactions" },
      { method: "GET", path: "/api/v1/admin/payments/{ref}", access: "perm:payments.read", summary: "Transaction detail and audit trail" },
      { method: "POST", path: "/api/v1/admin/payments/{ref}/reconcile", access: "perm:payments.write", summary: "Reconcile one payment" },
      { method: "POST", path: "/api/v1/admin/payments/{ref}/transfer", access: "perm:payments.write", summary: "Confirm or fail a pending bank transfer" },
      { method: "POST", path: "/api/v1/admin/payments/reconcile", access: "perm:payments.write", summary: "Reconcile all open payments and expire stale orders" },
      { method: "GET", path: "/api/v1/admin/refunds", access: "perm:refunds.read", summary: "Refund queue" },
      { method: "GET", path: "/api/v1/admin/refunds/{id}", access: "perm:refunds.read", summary: "Refund detail" },
      { method: "POST", path: "/api/v1/admin/refunds/{id}/review", access: "perm:refunds.write", summary: "Mark under review, approve or reject", body: { decision: "UNDER_REVIEW | APPROVE | REJECT", note: "string (required to reject)" } },
      { method: "GET", path: "/api/v1/admin/discounts", access: "perm:discounts.write", summary: "Discounts and promotions" },
      { method: "POST", path: "/api/v1/admin/discounts", access: "perm:discounts.write", summary: "Create a discount" },
      { method: "GET", path: "/api/v1/admin/discounts/{id}", access: "perm:discounts.write", summary: "Discount with usage" },
      { method: "PUT", path: "/api/v1/admin/discounts/{id}", access: "perm:discounts.write", summary: "Update a discount" },
      { method: "POST", path: "/api/v1/admin/discounts/{id}/status", access: "perm:discounts.write", summary: "Activate or deactivate" },
      { method: "POST", path: "/api/v1/admin/announcements", access: "perm:discounts.write", summary: "Send a promotion notification to customers" },
      { method: "GET", path: "/api/v1/admin/reviews", access: "perm:reviews.moderate", summary: "Review moderation queue" },
      { method: "PATCH", path: "/api/v1/admin/reviews/{id}", access: "perm:reviews.moderate", summary: "Publish, hide or reject a review" },
      { method: "GET", path: "/api/v1/admin/audit-logs", access: "perm:audit.read", summary: "Audit log search" },
      { method: "GET", path: "/api/v1/admin/app-logs", access: "perm:audit.read", summary: "Application log search" },
      { method: "GET", path: "/api/v1/admin/settings", access: "perm:settings.write", summary: "Delivery, tax and commerce settings" },
      { method: "PUT", path: "/api/v1/admin/settings", access: "perm:settings.write", summary: "Update settings" },
      { method: "GET", path: "/api/v1/admin/reports", access: "perm:reports.read", summary: "Available reports" },
      { method: "GET", path: "/api/v1/admin/reports/{report}", access: "perm:reports.read", summary: "Run a report (sales, revenue, transactions, orders, customers, products, inventory, refunds, payment-methods, support)", query: { from: "YYYY-MM-DD", to: "YYYY-MM-DD", format: "json | csv | pdf" } },
    ],
  },
  {
    tag: "Test Lab",
    description: "Administrator-only failure simulation. Every endpoint returns 404 when TEST_LAB_ENABLED is off. Each execution is stored as a run with a TLAB- reference.",
    endpoints: [
      { method: "GET", path: "/api/v1/test-lab", access: "perm:testlab.run", summary: "Scenario catalogue, active delays and the last run of each scenario" },
      { method: "POST", path: "/api/v1/test-lab/scenarios/{key}", access: "perm:testlab.run", summary: "Run a server-side scenario (application, performance or customer journey)", body: { params: "scenario parameters, e.g. { delayMs, minutes }" } },
      { method: "GET", path: "/api/v1/test-lab/http/{scenario}", access: "perm:testlab.run", summary: "Return a real HTTP failure: bad_request, unauthorized, forbidden, not_found, validation, rate_limit, server_error, bad_gateway, unavailable, timeout, slow", query: { delayMs: "timeout ≤ 30000, slow ≤ 15000" } },
      { method: "GET", path: "/api/v1/test-lab/delayed", access: "perm:testlab.run", summary: "Endpoint that honours the active API delay" },
      { method: "GET", path: "/api/v1/test-lab/runs", access: "perm:testlab.run", summary: "Run history", query: { category: "api | application | performance | journey", status: "string", page: "number" } },
      { method: "POST", path: "/api/v1/test-lab/runs", access: "perm:testlab.run", summary: "Record a scenario executed in the browser" },
      { method: "GET", path: "/api/v1/test-lab/runs/{ref}", access: "perm:testlab.run", summary: "Run detail with steps and created records" },
      { method: "GET", path: "/api/v1/test-lab/simulations", access: "perm:testlab.run", summary: "Active performance delays" },
      { method: "DELETE", path: "/api/v1/test-lab/simulations", access: "perm:testlab.run", summary: "Clear one delay (?area=) or all" },
    ],
  },
];

const ACCESS_TEXT: Record<string, string> = {
  public: "Public",
  optional: "Public (personalised when signed in)",
  user: "Signed-in user",
  customer: "Customer only",
};
export const accessLabel = (a: string) => ACCESS_TEXT[a] ?? `Staff: ${a.slice(5)}`;

const errorSchema = {
  type: "object",
  properties: {
    error: {
      type: "object",
      required: ["code", "message", "requestId"],
      properties: {
        code: { type: "string", example: "VALIDATION_ERROR" },
        message: { type: "string" },
        details: { type: "object", properties: { fields: { type: "object", additionalProperties: { type: "string" } } } },
        requestId: { type: "string", example: "req_1a2b3c4d5e6f7a8b" },
      },
    },
  },
};

export function openApiDocument(serverUrl: string) {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const g of API_GROUPS) {
    for (const e of g.endpoints) {
      const params = [
        ...[...e.path.matchAll(/\{(\w+)\}/g)].map((m) => ({ name: m[1], in: "path", required: true, schema: { type: "string" } })),
        ...Object.entries(e.query ?? {}).map(([name, description]) => ({ name, in: "query", required: false, description, schema: { type: "string" } })),
      ];
      const op: Record<string, unknown> = {
        tags: [g.tag],
        summary: e.summary,
        description: [`Access: ${accessLabel(e.access)}.`, e.notes].filter(Boolean).join(" "),
        security: e.access === "public" || e.access === "optional" ? [] : [{ cookieAuth: [] }, { bearerAuth: [] }],
        parameters: params.length ? params : undefined,
        responses: {
          "200": { description: "Success: `{ data: ... }`" },
          "4XX": { description: "Client error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
          "5XX": { description: "Server error", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } },
        },
      };
      if (e.body) {
        op.requestBody = {
          content: {
            "application/json": {
              schema: { type: "object", properties: Object.fromEntries(Object.entries(e.body).map(([k, d]) => [k, { description: d }])) },
            },
          },
        };
      }
      (paths[e.path] ??= {})[e.method.toLowerCase()] = op;
    }
  }
  return {
    openapi: "3.1.0",
    info: {
      title: "CommerceLab API",
      version: "1.0.0",
      description:
        "REST API for CommerceLab (web, Android and iOS). Amounts are whole Naira (NGN). Successful responses are `{ data }`; errors are `{ error: { code, message, details, requestId } }` and every response carries an `x-request-id` header. Cookie-authenticated mutations must come from the app's origin (CSRF protection). Bearer tokens (send `x-client-type: mobile` to sign-in endpoints) are not subject to the origin check.",
    },
    servers: [{ url: serverUrl }],
    tags: API_GROUPS.map((g) => ({ name: g.tag, description: g.description })),
    paths,
    components: {
      securitySchemes: {
        cookieAuth: { type: "apiKey", in: "cookie", name: "cl_session" },
        bearerAuth: { type: "http", scheme: "bearer" },
      },
      schemas: { Error: errorSchema },
    },
  };
}

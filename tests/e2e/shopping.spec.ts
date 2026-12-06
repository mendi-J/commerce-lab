import { expect, test, type Page } from "@playwright/test";
import { addAddressViaApi, registerViaUi, trackErrors } from "./helpers";

async function addCheapProducts(page: Page, count: number) {
  const status = await page.evaluate(async (n) => {
    const list = await (await fetch("/api/v1/products?inStock=true&pageSize=30&sort=price_asc")).json();
    const pool = list.data.items.filter((p: { stock: { available: number } }) => p.stock.available >= 20);
    const picks = pool.sort(() => Math.random() - 0.5).slice(0, n);
    for (const p of picks) {
      const r = await fetch("/api/v1/cart/items", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ productId: p.id, quantity: 1 }) });
      if (!r.ok) return r.status;
    }
    return 200;
  }, count);
  expect(status).toBe(200);
}

/** From the cart through to the payment page with the given method. */
async function checkout(page: Page, method: "CARD" | "BANK_TRANSFER" | "USSD" | "WALLET") {
  await page.goto("/checkout");
  await expect(page.getByTestId("checkout-step-cart")).toBeVisible();
  if ((await page.getByTestId("checkout-step-cart").getAttribute("data-state")) !== "current") await page.getByText("Start over").click();
  await page.getByTestId("checkout-next").click(); // → address
  await expect(page.getByTestId("address-option").first()).toBeVisible();
  await page.getByTestId("checkout-next").click(); // → delivery
  await page.getByTestId("delivery-option-STANDARD").click();
  await page.getByTestId("checkout-next").click(); // → discount
  await page.getByTestId("checkout-next").click(); // → review
  await expect(page.getByTestId("order-review")).toBeVisible();
  await page.getByTestId("checkout-next").click(); // → payment
  await page.getByTestId(`payment-method-${method}`).click();
  // Phones get a sticky bottom bar with its own button.
  await page.getByTestId(/^place-order(-mobile)?$/).locator("visible=true").first().click();
  await page.waitForURL("**/checkout/pay/**", { timeout: 30_000 });
}

test.describe("shopping", () => {
  test("browse, search, filter and view a product as a guest", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/");
    await page.getByRole("searchbox").first().fill("laptop");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=laptop/);
    await page.goto("/categories/mobile-phones");
    await expect(page.locator("a[href^='/products/']").first()).toBeVisible();
    await page.locator("a[href^='/products/']").first().click();
    await expect(page).toHaveURL(/\/products\/[a-z0-9-]+/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("guest checkout requires sign in", async ({ page }) => {
    await page.goto("/");
    await addCheapProducts(page, 1);
    await page.goto("/cart");
    await page.getByTestId("checkout-button").first().click();
    await expect(page).toHaveURL(/\/login\?next=%2Fcheckout|\/login\?next=\/checkout/);
  });

  test("cart editing, declined card, retry, confirmation and cancellation with refund", async ({ page }) => {
    const errors = trackErrors(page);
    await registerViaUi(page, "shop");
    await addAddressViaApi(page);
    await addCheapProducts(page, 2);

    await page.goto("/cart");
    await expect(page.getByTestId("cart-item")).toHaveCount(2);
    await page.getByTestId("cart-qty-inc").first().click();
    await expect(page.getByTestId("cart-qty").first()).toHaveText("2");
    await page.getByTestId("discount-input").fill("NOPE123");
    await page.getByTestId("discount-apply").click();
    await expect(page.getByText(/not valid/i)).toBeVisible();
    await page.getByTestId("cart-save-later").nth(1).click();
    await expect(page.getByTestId("saved-item")).toHaveCount(1);
    await page.getByTestId("move-to-cart").first().click();
    await expect(page.getByTestId("cart-item")).toHaveCount(2);

    await checkout(page, "CARD");
    await page.getByTestId("test-cards-toggle").click();
    await page.getByTestId("test-card-4000000000000002").click();
    await page.getByTestId("card-submit").click();
    await expect(page.getByTestId("payment-failed")).toBeVisible();
    await expect(page.getByTestId("payment-failure-reason")).toContainText(/declined/i);

    await page.getByTestId("payment-retry").click();
    await page.getByTestId("test-cards-toggle").click();
    await page.getByTestId("test-card-4111111111111111").click();
    await page.getByTestId("card-submit").click();
    await page.waitForURL("**/checkout/complete/**", { timeout: 30_000 });
    await expect(page.getByTestId("order-confirmed")).toBeVisible();
    const orderId = page.url().split("/").pop()!;

    await page.goto(`/account/orders/${orderId}`);
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-status", "CONFIRMED");
    await page.getByTestId("cancel-order").click();
    await page.getByTestId("cancel-reason").selectOption({ index: 1 });
    await page.getByTestId("confirm-cancel").click();
    await expect(page.getByTestId("order-status")).toHaveAttribute("data-status", "CANCELLED");
    await expect(page.getByTestId("order-payment-status")).toContainText(/refunded/i);

    await page.goto("/account/transactions");
    await expect(page.getByTestId("transaction-row")).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test("bank transfer and USSD payments", async ({ page }) => {
    await registerViaUi(page, "transfer");
    await addAddressViaApi(page);

    await addCheapProducts(page, 1);
    await checkout(page, "BANK_TRANSFER");
    await page.getByTestId("generate-account").click();
    await expect(page.getByTestId("transfer-number")).toHaveText(/\d{10}/);
    await page.getByTestId("transfer-simulate-success").click();
    await page.waitForURL("**/checkout/complete/**", { timeout: 30_000 });

    await addCheapProducts(page, 1);
    await checkout(page, "USSD");
    await page.getByTestId("ussd-bank").selectOption({ index: 1 });
    await page.getByTestId("ussd-start").click();
    await expect(page.getByTestId("ussd-code")).toContainText("*");
    await page.getByTestId("ussd-pin").fill("1234");
    await page.getByTestId("ussd-submit").click();
    await page.waitForURL("**/checkout/complete/**", { timeout: 30_000 });
  });

  test("wallet top-up then pay with wallet @mobile", async ({ page }) => {
    await registerViaUi(page, "wallet");
    await addAddressViaApi(page);
    await page.goto("/account/wallet");
    await page.getByTestId("fund-wallet").click();
    await page.getByTestId("fund-amount").fill("200000");
    await page.getByTestId("fund-continue").click();
    await page.getByTestId("test-cards-toggle").click();
    await page.getByTestId("test-card-4111111111111111").click();
    await page.getByTestId("card-submit").click();
    await expect(page.getByTestId("wallet-balance")).toContainText(/200,000/, { timeout: 30_000 });

    await addCheapProducts(page, 1);
    await checkout(page, "WALLET");
    await page.getByTestId("wallet-pay").click();
    await page.waitForURL("**/checkout/complete/**", { timeout: 30_000 });
  });
});

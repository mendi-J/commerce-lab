import { expect, test } from "@playwright/test";
import { adminLogin, login } from "./helpers";

const CUSTOMER_PAGES = ["/", "/products", "/categories/mobile-phones", "/cart", "/checkout", "/account", "/account/wallet", "/account/orders", "/account/transactions", "/account/refunds", "/account/support", "/account/notifications", "/account/profile", "/account/addresses", "/account/security", "/account/preferences", "/account/activity", "/api-docs"];
const ADMIN_PAGES = ["/admin", "/admin/orders", "/admin/transactions", "/admin/customers", "/admin/products", "/admin/inventory", "/admin/support", "/admin/reports", "/admin/test-lab"];

async function noHorizontalOverflow(page: import("@playwright/test").Page, paths: string[]) {
  const bad: string[] = [];
  for (const p of paths) {
    await page.goto(p);
    await page.waitForLoadState("networkidle");
    const { vw, sw } = await page.evaluate(() => ({ vw: document.documentElement.clientWidth, sw: document.documentElement.scrollWidth }));
    if (sw > vw + 1) bad.push(`${p}: ${sw}px > ${vw}px`);
  }
  expect(bad).toEqual([]);
}

test("customer pages fit a phone screen @mobile", async ({ page }) => {
  await login(page, "customer@commercelab.demo");
  await noHorizontalOverflow(page, CUSTOMER_PAGES);
});

test("admin pages fit a phone screen @mobile", async ({ page }) => {
  await adminLogin(page);
  await noHorizontalOverflow(page, ADMIN_PAGES);
});

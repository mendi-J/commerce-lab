import { expect, test } from "@playwright/test";
import { adminLogin, trackErrors } from "./helpers";

test.describe("admin portal", () => {
  test("dashboard shows metrics and switches date range", async ({ page }) => {
    const errors = trackErrors(page);
    await adminLogin(page);
    await expect(page.getByTestId("dashboard-metric-net-revenue")).toBeVisible();
    await expect(page.getByTestId("dashboard-metric-orders")).toBeVisible();
    await page.getByTestId("range-7d").click();
    await expect(page).toHaveURL(/range=7d/);
    await expect(page.getByTestId("chart-order-status")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("fulfils a confirmed order step by step", async ({ page }) => {
    await adminLogin(page);
    // Find a confirmed order through the API (same-origin fetch keeps the session cookie).
    const id = await page.evaluate(async () => {
      const r = await (await fetch("/api/v1/admin/orders?status=CONFIRMED&pageSize=1")).json();
      return r.data.items[0]?.id as string | undefined;
    });
    test.skip(!id, "no confirmed order in the data set");
    await page.goto(`/admin/orders/${id}`);
    await page.getByTestId("order-status-select").selectOption("PROCESSING");
    await page.getByTestId("order-status-submit").click();
    await expect(page.getByTestId("order-status-select").locator("option[value='READY_FOR_DISPATCH']")).toHaveCount(1);
  });

  test("lists products, customers, transactions and audit logs", async ({ page }) => {
    const errors = trackErrors(page);
    await adminLogin(page);
    for (const path of ["/admin/products", "/admin/customers", "/admin/transactions", "/admin/refunds", "/admin/inventory", "/admin/discounts", "/admin/reviews", "/admin/audit-logs", "/admin/app-logs", "/admin/settings"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});

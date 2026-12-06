import { expect, test } from "@playwright/test";
import { adminLogin, login, registerViaUi, trackErrors } from "./helpers";

test.describe("support desk", () => {
  test("customer ticket is answered and resolved by an agent", async ({ browser }) => {
    const customer = await browser.newPage();
    await registerViaUi(customer, "desk"); // fresh customer: ticket creation is rate-limited per customer
    await customer.goto("/account/support/new");
    await customer.getByTestId("ticket-category").selectOption("DELIVERY");
    const subject = `Delivery question ${Date.now()}`;
    await customer.getByTestId("ticket-subject").fill(subject);
    await customer.getByTestId("ticket-description").fill("Can my order be delivered on Saturday morning instead of Friday?");
    await customer.getByTestId("ticket-submit").click();
    await expect(customer.getByTestId("ticket-messages")).toBeVisible();
    const ticketUrl = customer.url();
    const ticketId = ticketUrl.split("/").pop()!;

    const agent = await browser.newPage();
    const errors = trackErrors(agent);
    await adminLogin(agent, "support@commercelab.demo");
    await agent.goto(`/admin/support/${ticketId}`);
    await expect(agent.getByText(subject)).toBeVisible();
    // Auto-assignment may already have given the ticket to this agent, in which case the button is hidden.
    const assignMe = agent.getByTestId("support-assign-me");
    if (await assignMe.isVisible()) await assignMe.click();
    await agent.waitForLoadState("networkidle");

    await agent.getByTestId("support-internal-toggle").click();
    await agent.getByTestId("support-reply-body").fill("Internal: courier confirmed Saturday slots exist.");
    await agent.getByTestId("support-reply").click();
    // The composer clears once the request has completed (the text alone could still be in the textarea).
    await expect(agent.getByTestId("support-reply-body")).toHaveValue("");
    await expect(agent.getByText("Internal: courier confirmed Saturday slots exist.")).toBeVisible();

    // Wait for the post-submit refresh to settle so it doesn't clear what we type next.
    await agent.waitForLoadState("networkidle");
    await agent.getByTestId("support-reply-toggle").click();
    await expect(async () => {
      await agent.getByTestId("support-reply-body").fill("Yes, we can deliver on Saturday morning.");
      await expect(agent.getByTestId("support-reply-body")).toHaveValue("Yes, we can deliver on Saturday morning.", { timeout: 1000 });
    }).toPass();
    await agent.getByTestId("support-reply").click();
    await expect(agent.getByTestId("support-reply-body")).toHaveValue("");
    await expect(agent.getByText("Yes, we can deliver on Saturday morning.")).toBeVisible();

    await agent.getByTestId("support-resolve").click();
    await agent.getByTestId("support-resolution-note").fill("Delivery rescheduled to Saturday.");
    await agent.getByTestId("support-dialog-confirm").click();
    await expect(agent.getByText("Resolved", { exact: true }).first()).toBeVisible();
    expect(errors).toEqual([]);

    await customer.reload();
    await expect(customer.getByText("Yes, we can deliver on Saturday morning.")).toBeVisible();
    await expect(customer.getByText("Internal: courier confirmed")).toHaveCount(0);
    await expect(customer.getByTestId("ticket-status")).toContainText(/resolved/i);
  });

  test("support agents cannot open the Test Lab or reports", async ({ page }) => {
    await adminLogin(page, "support@commercelab.demo");
    await page.goto("/admin/test-lab");
    await expect(page).toHaveURL(/forbidden/);
    await page.goto("/admin/reports");
    await expect(page).toHaveURL(/forbidden/);
  });

  test("customers cannot reach the admin portal", async ({ page }) => {
    await login(page, "customer@commercelab.demo");
    await page.goto("/admin");
    await expect(page).toHaveURL(/forbidden|login/);
  });
});

test.describe("reports", () => {
  test("switches report, searches and exports CSV and PDF", async ({ page }) => {
    const errors = trackErrors(page);
    await adminLogin(page);
    await page.goto("/admin/reports?report=sales");
    await expect(page.getByTestId("report-summary")).toBeVisible();
    await page.getByTestId("report-tab-transactions").click();
    await expect(page).toHaveURL(/report=transactions/);
    await expect(page.getByTestId("report-rows")).toBeVisible();

    const [csv] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-export-csv").click()]);
    expect(csv.suggestedFilename()).toMatch(/\.csv$/);
    const [pdf] = await Promise.all([page.waitForEvent("download"), page.getByTestId("report-export-pdf").click()]);
    expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
    expect(errors).toEqual([]);
  });
});

test.describe("test lab", () => {
  test("runs API, application and journey scenarios and records them", async ({ page }) => {
    await adminLogin(page);
    await page.goto("/admin/test-lab");
    const status = (key: string) => page.locator(`[data-testid="testlab-run-status"][data-scenario="${key}"]`);

    for (const [tab, key] of [
      ["api", "http.not_found"],
      ["api", "http.server_error"],
      ["application", "app.payment_declined"],
      ["journey", "journey.purchase"],
    ] as const) {
      await page.getByTestId(`testlab-tab-${tab}`).click();
      await page.getByTestId(`testlab-run-${key}`).click();
      await expect(status(key)).toHaveAttribute("data-status", "PASSED", { timeout: 60_000 });
    }
    await expect(page.getByTestId("testlab-history-row").first()).toBeVisible();
  });
});

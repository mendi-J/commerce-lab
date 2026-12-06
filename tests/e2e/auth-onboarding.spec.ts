import { expect, test } from "@playwright/test";
import { login, registerViaUi, trackErrors } from "./helpers";

test.describe("authentication", () => {
  test("register validation, then onboarding through completion", async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto("/register");
    await page.getByTestId("register-submit").click();
    await expect(page.getByText("First name is required")).toBeVisible();
    await expect(page.getByText("You must accept the terms and conditions")).toBeVisible();

    await registerViaUi(page, "onboard");
    const step = (n: number) => page.locator(`[data-testid="onboarding-step"][data-step="${n}"]`);

    // 2: verify email with the code shown in demo mode
    await page.getByTestId("onboarding-email-resend").click();
    const emailCode = (await page.getByTestId("dev-code").locator("span.font-mono").textContent())!.trim();
    await page.getByTestId("onboarding-email-code").fill(emailCode);
    await page.getByTestId("onboarding-next").click();
    await expect(step(3)).toBeVisible();

    // 3: personal info (prefilled), 4: phone — skip, 5: preferences
    await page.getByTestId("onboarding-next").click();
    await expect(step(4)).toBeVisible();
    await page.getByTestId("onboarding-skip").click();
    await expect(step(5)).toBeVisible();
    await page.getByTestId("onboarding-next").click();
    await expect(page.getByText("Choose a typical budget")).toBeVisible();
    await page.getByTestId("budget-50k_200k").click();
    await page.getByTestId("frequency-monthly").click();
    await page.getByTestId("interest-deals").click();
    await page.getByTestId("onboarding-next").click();
    await expect(step(6)).toBeVisible();

    // Leave and come back: progress resumes at the saved step.
    await page.goto("/");
    await page.goto("/onboarding");
    await expect(step(6)).toBeVisible();

    await page.getByTestId("onboarding-skip").click();
    await expect(step(7)).toBeVisible();
    await page.getByTestId("address-street").fill("14 Awolowo Road");
    await page.getByTestId("address-city").fill("Ikoyi");
    await page.getByTestId("address-state").selectOption("Lagos");
    await page.getByTestId("onboarding-next").click();
    await expect(step(8)).toBeVisible();
    await page.getByTestId("onboarding-next").click();
    await expect(step(9)).toBeVisible();
    await page.getByTestId("onboarding-finish").click();
    await expect(page.getByTestId("onboarding-complete")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("wrong password shows an error; correct one honours ?next", async ({ page }) => {
    await page.goto("/login?next=/account/orders");
    await page.getByTestId("login-email").fill("customer@commercelab.demo");
    await page.getByTestId("login-password").fill("Wrong@1234");
    await page.getByTestId("login-submit").click();
    await expect(page.getByTestId("login-error")).toBeVisible();
    await page.getByTestId("login-password").fill("Demo@12345");
    await page.getByTestId("login-submit").click();
    await expect(page).toHaveURL(/\/account\/orders/);
  });

  test("forgot and reset password", async ({ page }) => {
    const { email } = await registerViaUi(page, "reset");
    await page.context().clearCookies();
    await page.goto("/forgot-password");
    await page.getByTestId("forgot-email").fill(email);
    await page.getByTestId("forgot-submit").click();
    await expect(page.getByTestId("forgot-success")).toBeVisible();
    await page.getByTestId("dev-reset-link").click();
    await page.getByTestId("reset-password").fill("Brandnew@123");
    await page.getByTestId("reset-confirm").fill("Brandnew@123");
    await page.getByTestId("reset-submit").click();
    await expect(page).toHaveURL(/\/login/);
    await login(page, email, "Brandnew@123");
  });

  test("protected pages redirect to sign in", async ({ page }) => {
    await page.goto("/account/orders");
    await expect(page).toHaveURL(/\/login\?next=/);
  });
});

test.describe("account", () => {
  // Ticket creation is rate-limited per customer, so tickets come from a fresh account.
  test("new customer opens a support ticket with an attachment and replies", async ({ page }) => {
    const errors = trackErrors(page);
    await registerViaUi(page, "ticket");
    await page.goto("/account/support/new");
    await page.getByTestId("ticket-category").selectOption("GENERAL");
    await page.getByTestId("ticket-subject").fill("Do you deliver to Abuja?");
    await page.getByTestId("ticket-description").fill("I would like to know whether express delivery covers Abuja.");
    await page.getByTestId("ticket-attachments-input").setInputFiles({ name: "note.txt", mimeType: "text/plain", buffer: Buffer.from("hello") });
    await page.getByTestId("ticket-submit").click();
    await expect(page.getByTestId("ticket-messages")).toBeVisible();
    await expect(page.getByTestId("ticket-attachment").first()).toBeVisible();
    await page.getByTestId("ticket-reply").fill("Adding a bit more detail: it's for Wuse 2.");
    await page.getByTestId("ticket-reply-submit").click();
    await expect(page.getByText("it's for Wuse 2.")).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("customer manages addresses and notifications", async ({ page }) => {
    const errors = trackErrors(page);
    await login(page, "customer@commercelab.demo");
    await page.goto("/account");
    await expect(page.getByTestId("account-overview")).toBeVisible();

    await page.goto("/account/addresses");
    const before = await page.getByTestId("address-card").count();
    await page.getByTestId("address-add").click();
    await page.getByTestId("address-recipient").fill("Amaka Nwosu");
    await page.getByTestId("address-phone").fill("08031234567");
    await page.getByTestId("address-street").fill("5 Bode Thomas Street, Surulere");
    await page.getByTestId("address-city").fill("Surulere");
    await page.getByTestId("address-state").selectOption("Lagos");
    await page.getByTestId("address-save").click();
    await expect(page.getByTestId("address-card")).toHaveCount(before + 1);
    // Clean up the address we created.
    await page.getByTestId("address-card").last().getByTestId("address-delete").click();
    await page.getByRole("button", { name: /delete/i }).last().click();
    await expect(page.getByTestId("address-card")).toHaveCount(before);

    await page.goto("/account/notifications");
    await page.getByTestId("notifications-mark-all").click();
    await expect(page.locator('[data-testid="notification-item"][data-unread="true"]')).toHaveCount(0);

    expect(errors).toEqual([]);
  });
});

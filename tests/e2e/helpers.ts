import { expect, type Page } from "@playwright/test";

export const DEMO_PASSWORD = "Demo@12345";
export const uniqueEmail = (tag: string) => `e2e+${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.ng`;
export const uniquePhone = () => `081${String(Math.floor(Math.random() * 1e8)).padStart(8, "0")}`;

/** Collects uncaught page errors so each test can assert the UI stayed healthy. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  return errors;
}

export async function login(page: Page, email: string, password = DEMO_PASSWORD, next?: string) {
  await page.goto(next ? `/login?next=${encodeURIComponent(next)}` : "/login");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page).not.toHaveURL(/\/login/, { timeout: 20_000 });
}

export async function adminLogin(page: Page, email = "admin@commercelab.demo") {
  await page.goto("/admin/login");
  await page.getByTestId("admin-login-email").fill(email);
  await page.getByTestId("admin-login-password").fill(DEMO_PASSWORD);
  await page.getByTestId("admin-login-submit").click();
  await expect(page).toHaveURL(/\/admin(\/|$|\?)/, { timeout: 20_000 });
  await expect(page).not.toHaveURL(/\/admin\/login/);
}

/** Registers a customer through the UI and lands on onboarding. */
export async function registerViaUi(page: Page, tag: string) {
  const email = uniqueEmail(tag);
  await page.goto("/register");
  await page.getByTestId("register-firstName").fill("Chidi");
  await page.getByTestId("register-lastName").fill("Obi");
  await page.getByTestId("register-email").fill(email);
  await page.getByTestId("register-phone").fill(uniquePhone());
  await page.getByTestId("register-password").fill("Strong@123");
  await page.getByTestId("register-confirmPassword").fill("Strong@123");
  await page.getByTestId("register-terms").check();
  await page.getByTestId("register-submit").click();
  await page.waitForURL("**/onboarding", { timeout: 30_000 });
  return { email, password: "Strong@123" };
}

/** Adds an address through the API (same-origin fetch from the page, so CSRF passes). */
export async function addAddressViaApi(page: Page) {
  const status = await page.evaluate(async () => {
    const r = await fetch("/api/v1/account/addresses", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ recipientName: "Chidi Obi", phone: "08031234567", street: "22 Allen Avenue, Ikeja", city: "Ikeja", state: "Lagos", isDefault: true }),
    });
    return r.status;
  });
  expect(status).toBe(201);
}

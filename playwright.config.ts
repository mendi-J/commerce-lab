import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a running app (default http://localhost:3300).
 * Start it first: `npm run dev` (or `docker compose up`), or set E2E_BASE_URL.
 */
const RUN_IP = `10.99.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"], ["html", { outputFolder: "playwright-report", open: "never" }], ["junit", { outputFile: "test-results/e2e-junit.xml" }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3300",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    // A distinct synthetic client IP per run keeps IP-based rate limits (e.g. login) from leaking between runs.
    // Sent as cf-connecting-ip (trusted first, as on Cloudflare) and x-forwarded-for (Node.js fallback).
    extraHTTPHeaders: { "cf-connecting-ip": RUN_IP, "x-forwarded-for": RUN_IP },
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] }, grep: /@mobile/ },
  ],
});

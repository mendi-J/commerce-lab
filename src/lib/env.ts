const isProd = process.env.NODE_ENV === "production";

function bool(value: string | undefined, fallback: boolean) {
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1";
}

export const env = {
  isProd,
  appUrl: process.env.APP_URL ?? "http://localhost:3300",
  get sessionSecret() {
    const s = process.env.SESSION_SECRET;
    if (!s || s.length < 32) {
      if (isProd) throw new Error("SESSION_SECRET must be set to 32+ characters in production");
      return "dev-only-insecure-session-secret-change-me-0000";
    }
    return s;
  },
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS ?? 12),
  sessionRememberTtlHours: Number(process.env.SESSION_REMEMBER_TTL_HOURS ?? 720),
  devMailboxEnabled: bool(process.env.DEV_MAILBOX_ENABLED, !isProd),
  testLabEnabled: bool(process.env.TEST_LAB_ENABLED, !isProd),
  demoAccountsEnabled: bool(process.env.ENABLE_DEMO_ACCOUNTS, !isProd),
};

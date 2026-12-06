// Values are read on access, not at module load: on Cloudflare Workers, OpenNext copies the Worker's
// variables and secrets into process.env per request, which can be after this module is evaluated.
const isProdNow = () => process.env.NODE_ENV === "production";

function bool(value: string | undefined, fallback: boolean) {
  if (value === undefined || value === "") return fallback;
  return value === "true" || value === "1";
}

export const env = {
  get isProd() {
    return isProdNow();
  },
  get appUrl() {
    return process.env.APP_URL ?? "http://localhost:3300";
  },
  /** Deployment environment label for health checks: "production", "staging", "preview" or "development". */
  get appEnv() {
    return process.env.APP_ENV ?? (isProdNow() ? "production" : "development");
  },
  get sessionSecret() {
    const s = process.env.SESSION_SECRET;
    if (!s || s.length < 32) {
      if (isProdNow()) throw new Error("SESSION_SECRET must be set to 32+ characters in production");
      return "dev-only-insecure-session-secret-change-me-0000";
    }
    return s;
  },
  get sessionTtlHours() {
    return Number(process.env.SESSION_TTL_HOURS ?? 12);
  },
  get sessionRememberTtlHours() {
    return Number(process.env.SESSION_REMEMBER_TTL_HOURS ?? 720);
  },
  get devMailboxEnabled() {
    return bool(process.env.DEV_MAILBOX_ENABLED, !isProdNow());
  },
  get testLabEnabled() {
    return bool(process.env.TEST_LAB_ENABLED, !isProdNow());
  },
  get demoAccountsEnabled() {
    return bool(process.env.ENABLE_DEMO_ACCOUNTS, !isProdNow());
  },
};

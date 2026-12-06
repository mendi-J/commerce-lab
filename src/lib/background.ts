import "server-only";
import { after } from "next/server";

/**
 * Runs best-effort side work (audit rows, application logs, notification emails) without delaying
 * the response, and keeps the request alive until it settles.
 *
 * The work starts immediately, exactly as the previous fire-and-forget calls did, so code that
 * reads those rows later in the same request still sees them. Handing the promise to `after()`
 * registers it with the platform's `waitUntil`: on Cloudflare Workers that stops the runtime from
 * cancelling it once the response is sent; on Node.js it changes nothing.
 *
 * Outside a request (seed script, tests) `after()` throws; the promise still runs on its own there.
 */
export function runInBackground(task: Promise<unknown>): void {
  const settled = task.then(
    () => undefined,
    () => undefined, // failures stay silent, as before: these writes must never break a request
  );
  try {
    after(settled);
  } catch {
    // Not inside a request scope.
  }
}

import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every CommerceLab route renders on demand (no ISR, no fetch cache, no revalidate), so no
// incremental cache, tag cache or revalidation queue is configured: no R2, KV or Durable Objects.
// If static regeneration is introduced later, add an R2 incremental cache here
// (https://opennext.js.org/cloudflare/caching).
export default defineCloudflareConfig({});

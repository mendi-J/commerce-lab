// Post-deploy smoke test. Read-only: safe against production.
//
//   node scripts/smoke.mjs <base-url> [expected-commit-sha]
//
// Checks that /api/health is OK with the database up, that the expected commit is the one serving
// (retrying while a new version propagates), and that key pages and read-only APIs respond.
// For a Worker behind Cloudflare Access (staging), set CF_ACCESS_CLIENT_ID / CF_ACCESS_CLIENT_SECRET
// to a service token.
const [base, expectedSha] = process.argv.slice(2);
if (!base) {
  console.error("usage: node scripts/smoke.mjs <base-url> [expected-commit-sha]");
  process.exit(2);
}
const headers = {};
if (process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET) {
  headers["CF-Access-Client-Id"] = process.env.CF_ACCESS_CLIENT_ID;
  headers["CF-Access-Client-Secret"] = process.env.CF_ACCESS_CLIENT_SECRET;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (ok, msg) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${msg}`);
  if (!ok) failed++;
};

// 1. Health, database and deployed commit (new versions can take a few seconds to serve everywhere).
let health = null;
for (let attempt = 1; attempt <= 12; attempt++) {
  try {
    const r = await fetch(`${base}/api/health`, { headers, cache: "no-store" });
    health = { status: r.status, body: await r.json() };
    if (r.status === 200 && (!expectedSha || health.body.commit === expectedSha)) break;
  } catch (e) {
    health = { status: 0, body: { error: String(e) } };
  }
  await sleep(5000);
}
console.log(`health: ${JSON.stringify(health?.body)}`);
check(health?.status === 200, `/api/health returns 200 (got ${health?.status})`);
check(health?.body?.checks?.database?.status === "up", "database is reachable");
if (expectedSha) check(health?.body?.commit === expectedSha, `serving commit ${expectedSha} (got ${health?.body?.commit})`);

// 2. Pages and read-only endpoints.
const targets = [
  ["/", "text/html"],
  ["/login", "text/html"],
  ["/products", "text/html"],
  ["/api/v1/categories", "application/json"],
  ["/api/v1/products?pageSize=1", "application/json"],
  ["/api/openapi.json", "application/json"],
];
for (const [path, type] of targets) {
  try {
    const r = await fetch(`${base}${path}`, { headers, redirect: "manual" });
    check(r.status === 200 && (r.headers.get("content-type") ?? "").includes(type), `GET ${path} -> ${r.status} ${r.headers.get("content-type")}`);
  } catch (e) {
    check(false, `GET ${path} -> ${e}`);
  }
}

if (health?.body?.workerVersion?.id) console.log(`worker version: ${health.body.workerVersion.id}`);
if (failed) {
  console.error(`${failed} smoke check(s) failed`);
  process.exit(1);
}
console.log("smoke checks passed");

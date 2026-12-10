// Reads `wrangler deployments status --json` from stdin and prints the Worker version ID that
// serves the most traffic in the current deployment, or nothing if there is no deployment yet.
// Used by .github/workflows/deploy.yml to remember what to roll back to.
let input = "";
process.stdin.on("data", (chunk) => (input += chunk));
process.stdin.on("end", () => {
  try {
    const deployment = JSON.parse(input);
    const top = [...(deployment.versions ?? [])].sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0))[0];
    process.stdout.write(top?.version_id ?? "");
  } catch {
    process.stdout.write("");
  }
});

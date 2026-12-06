// Runs after `opennextjs-cloudflare build`.
//
// pdfkit -> fontkit -> unicode-properties loads its Unicode data with
// readFileSync(new URL("./data.trie", import.meta.url)). Inside the Worker that resolves to
// /bundle/data.trie, so the file is copied next to the Worker entry and uploaded as a Data module
// (see "find_additional_modules" and "rules" in wrangler.jsonc). Without it, receipt and report
// PDFs fail on Cloudflare with "no such file or directory, readAll '/bundle/data.trie'".
import { copyFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const source = require.resolve("unicode-properties/data.trie");
const target = ".open-next/data.trie";

if (!existsSync(".open-next/worker.js")) {
  console.error("cf-postbuild: .open-next/worker.js not found; run `opennextjs-cloudflare build` first");
  process.exit(1);
}
copyFileSync(source, target);
console.log(`cf-postbuild: copied ${source} -> ${target}`);

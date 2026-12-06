import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/api/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 60_000,
    // API suites share one running server and database; keep them sequential for deterministic stock/limits.
    fileParallelism: false,
    reporters: ["default", "junit"],
    outputFile: { junit: "test-results/vitest-junit.xml" },
  },
});

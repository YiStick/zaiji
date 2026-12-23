/** @file @zaiji/asset-extractor 离线解包、转换与四项 ≥ 95% 覆盖率门禁配置。 */
import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    pool: "threads",
    maxWorkers: Math.min(4, availableParallelism()),
    testTimeout: 15_000,
    include: ["tests/**/*.test.ts", "tests/**/*.vitest.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: process.env.CI
        ? ["text", "json-summary"]
        : ["text", "json-summary", "html"],
      reportsDirectory: "coverage",
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});

/** @file @zaiji/ui 单元测试、组件交互与四项 ≥ 95% 覆盖率门禁配置。 */
import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    /** 保持按文件隔离的同时复用每 worker 的 jsdom 上下文，消除 Windows CI 重复建环境开销。 */
    pool: "vmThreads",
    maxWorkers: Math.min(4, availableParallelism()),
    testTimeout: 15_000,
    setupFiles: ["tests/setup.ts"],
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

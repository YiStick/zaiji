/** @file @zaiji/stage3d 双分支 3D 舞台与四项 ≥ 95% 覆盖率门禁配置。 */
import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    /** THREE.GLTFLoader 依赖同 Realm 二进制类型判断，使用 threads 池保证兼容与隔离。 */
    pool: "threads",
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

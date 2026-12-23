/** @file @zaiji/stage3d 双分支 3D 舞台与四项 ≥ 95% 覆盖率门禁配置。 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.ts", "tests/**/*.vitest.tsx"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "json-summary", "html"],
      reportsDirectory: "coverage",
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});

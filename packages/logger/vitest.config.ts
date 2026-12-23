/** @file @zaiji/logger 单元测试与四项 ≥ 95% 覆盖率门禁配置。 */
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      reporter: ["text", "json-summary", "html"],
      reportsDirectory: "coverage",
      thresholds: { statements: 95, branches: 95, functions: 95, lines: 95 },
    },
  },
});

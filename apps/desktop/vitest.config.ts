/** @file 配置前端组件测试与覆盖率，统计全部项目源码而非仅已加载模块。 */
import { availableParallelism } from 'node:os';
import { configDefaults, defineConfig } from 'vitest/config';
import { heroSkillIndex } from './tools/hero-skill-index-plugin.ts';
import { appearanceCatalogPlugin } from './tools/appearance-catalog-plugin.ts';
import { optimizedPublicAssets } from './tools/optimized-public-plugin.ts';
import { shuRulesPlugin } from './tools/shu-rules-plugin.ts';

/** 使用浏览器存储、DOM 或窗口桥接的 TS 测试，路径与普通测试入口共用。 */
const domTests = [
  'tests/app-updater-store.test.ts',
  'tests/batch-launch-pipeline.test.ts',
  'tests/batch-launch.test.ts',
  'tests/client-settings-persist.test.ts',
  'tests/client-settings.test.ts',
  'tests/game-update-launch.test.ts',
  'tests/global-stores-adapters.test.ts',
  'tests/instance-readiness.test.ts',
  'tests/launch-performance.test.ts',
  'tests/launch-timing-history.test.ts',
  'tests/native-creation.test.ts',
  'tests/pet-alpha-hit.test.ts',
  'tests/pet-bridge-validation.test.ts',
  'tests/pet-character-bridge.test.ts',
  'tests/pet-layout.test.ts',
  'tests/pet-passthrough.test.ts',
  'tests/pet-performances.test.ts',
  'tests/pet-render-quality.test.ts',
  'tests/result-cache.test.ts',
  'tests/startup-experiments.test.ts',
  'tests/startup-layout-legacy.test.ts',
  'tests/startup-layout.test.ts',
  'tests/startup-native-pipeline.test.ts',
  'tests/startup-render-budget.test.ts',
  'tests/team-result-cache.test.ts',
  'tests/window-frames.test.ts',
  'tests/window-preview-lifecycle.test.ts',
  'tests/window-tiling.test.ts',
];

/** 识别 CI 虚拟化低核环境，留出系统与覆盖率汇总余量以降低线程饥饿超时。 */
const isCi = Boolean(process.env.CI);

export default defineConfig({
  /** 测试与生产构建共用真实分片索引，避免测试依赖另一份手工映射。 */
  plugins: [optimizedPublicAssets(), heroSkillIndex(), appearanceCatalogPlugin(), shuRulesPlugin()],
  test: {
    /** 本地最多四线程，CI 最多三线程；超时余量吸收 CI 覆盖率与惰性编译抖动。 */
    pool: 'threads',
    maxWorkers: Math.min(isCi ? 3 : 4, availableParallelism()),
    testTimeout: isCi ? 30_000 : 15_000,
    /** 每个文件保留独立状态，只有 DOM 项目初始化浏览器及组件测试替身。 */
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['tests/**/*.test.ts'],
          exclude: [...configDefaults.exclude, ...domTests],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['tests/ui/**/*.vitest.tsx', ...domTests],
          setupFiles: ['tests/ui/setup.ts'],
          benchmark: { include: [] },
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      reporter: process.env.CI ? ['text', 'json-summary'] : ['text', 'json-summary', 'html'],
      reportsDirectory: 'coverage',
      // 当前基线防止覆盖率倒退，目标是持续提升至各项 100%。
      thresholds: { statements: 85, branches: 72, functions: 79, lines: 91 },
    },
  },
});

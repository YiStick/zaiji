/** @file Tree Shaking 自动化门禁静态规则与体积预算纯函数回归测试。 */
import { describe, expect, it } from 'vitest';
import {
  TREESHAKE_BUDGET_BYTES,
  auditSizeBudgets,
  type EntryBundleMetrics,
} from '../tools/treeshake/budgets';
import { auditSingleSourceFile } from '../tools/treeshake/source-audit';

describe('verify-treeshake 纯函数规则', () => {
  it('拦截 import * as THREE 命名空间全量导入并放行精确具名导入', () => {
    const bad = auditSingleSourceFile(
      'apps/desktop/src/features/desktop-pet/renderer/demo.ts',
      "import * as THREE from 'three';\nexport const v = new THREE.Vector3();",
      false,
    );
    expect(bad).toHaveLength(1);
    expect(bad[0]?.category).toBe('source-import');

    const good = auditSingleSourceFile(
      'apps/desktop/src/features/desktop-pet/renderer/demo.ts',
      "import { Vector3 } from 'three';\nexport const v = new Vector3();",
      false,
    );
    expect(good).toHaveLength(0);
  });

  it('拦截底层子包顶层裸调用 ensureDialogOriginTracker() 并放行函数体内调用', () => {
    const bad = auditSingleSourceFile(
      'packages/ui/src/common/dialog-origin.ts',
      'export function ensureDialogOriginTracker() {}\nensureDialogOriginTracker();\n',
      true,
    );
    expect(bad).toHaveLength(1);
    expect(bad[0]?.category).toBe('source-import');

    const good = auditSingleSourceFile(
      'packages/ui/src/common/dialog-origin.ts',
      'export function ensureDialogOriginTracker() {}\nexport function init() { ensureDialogOriginTracker(); }\n',
      true,
    );
    expect(good).toHaveLength(0);
  });

  it('体积超出防回退预算上限时准确报错', () => {
    const entries: EntryBundleMetrics[] = [
      {
        entry: 'index.html',
        staticChunks: 10,
        staticJsBytes: TREESHAKE_BUDGET_BYTES.indexStaticJs + 1024,
        staticCssBytes: 100 * 1024,
        directDynamicImports: 25,
        totalReachableChunks: 40,
      },
      {
        entry: 'pet.html',
        staticChunks: 12,
        staticJsBytes: 460 * 1024,
        staticCssBytes: 18 * 1024,
        directDynamicImports: 0,
        totalReachableChunks: 12,
      },
      {
        entry: 'pet-fengmo.html',
        staticChunks: 7,
        staticJsBytes: 415 * 1024,
        staticCssBytes: TREESHAKE_BUDGET_BYTES.petFengmoStaticCss + 2048,
        directDynamicImports: 0,
        totalReachableChunks: 7,
      },
    ];
    const violations = auditSizeBudgets(entries, [
      { file: 'assets/dispose-three-abc.js', bytes: 570 * 1024 },
      { file: 'assets/client-logger-xyz.js', bytes: TREESHAKE_BUDGET_BYTES.clientLoggerChunk + 1 },
    ]);
    expect(violations).toHaveLength(3);
    expect(violations.every((item) => item.category === 'size-budget')).toBe(true);
  });
});

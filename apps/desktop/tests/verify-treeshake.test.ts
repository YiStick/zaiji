/** @file Tree Shaking 自动化门禁静态规则与体积预算纯函数回归测试。 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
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

  it('[正反双测] 全图构建实测金样本（465.4 KB）放行、重型页回退固定字节阻断且 PR CI 强制在构建后接入 verify:treeshake', () => {
    const goldenEntries: EntryBundleMetrics[] = [
      {
        entry: 'index.html',
        staticChunks: 4,
        staticJsBytes: 476_581,
        staticCssBytes: 123_392,
        directDynamicImports: 25,
        totalReachableChunks: 40,
      },
      {
        entry: 'pet.html',
        staticChunks: 11,
        staticJsBytes: 502_067,
        staticCssBytes: 21_402,
        directDynamicImports: 0,
        totalReachableChunks: 11,
      },
      {
        entry: 'pet-fengmo.html',
        staticChunks: 4,
        staticJsBytes: 431_411,
        staticCssBytes: 25_702,
        directDynamicImports: 0,
        totalReachableChunks: 4,
      },
    ];
    const baseChunks = [{ file: 'assets/dispose-three-abc.js', bytes: 585_933 }];
    expect(auditSizeBudgets(goldenEntries, baseChunks)).toHaveLength(0);

    // 正向固定字节阻断：模拟典型懒加载业务页（+40 KB）误入首屏或越过 495 KB 防回退上限，防止预算被意外无限放宽。
    for (const regressedBytes of [495 * 1024 + 1, 476_581 + 40 * 1024]) {
      const regressed = goldenEntries.map((item) =>
        item.entry === 'index.html' ? { ...item, staticJsBytes: regressedBytes } : item,
      );
      const blocked = auditSizeBudgets(regressed, baseChunks);
      expect(blocked).toHaveLength(1);
      expect(blocked[0]).toMatchObject({ category: 'size-budget', target: 'index.html' });
    }

    const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
    const ciYml = readFileSync(join(repoRoot, '.github/workflows/ci.yml'), 'utf8');
    const frontendStart = ciYml.indexOf('\n  frontend-static:');
    const nextJobStart = ciYml.indexOf('\n  desktop-coverage:');
    expect(frontendStart).toBeGreaterThan(0);
    expect(nextJobStart).toBeGreaterThan(frontendStart);
    const frontendJob = ciYml.slice(frontendStart, nextJobStart);
    const buildMatch = /^\s*run:\s*pnpm --dir apps\/desktop build\s*$/m.exec(frontendJob);
    const treeshakeMatch = /^\s*run:\s*pnpm verify:treeshake\s*$/m.exec(frontendJob);
    expect(buildMatch).not.toBeNull();
    expect(treeshakeMatch).not.toBeNull();
    expect(treeshakeMatch!.index).toBeGreaterThan(buildMatch!.index);
  });
});

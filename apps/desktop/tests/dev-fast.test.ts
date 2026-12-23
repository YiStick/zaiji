/** @file 智能快速开发入口 dev-fast.ts 的读取组件检测与步骤调度单元测试。 */
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import {
  REQUIRED_READER_ARTIFACTS,
  buildDevFastPlan,
  checkReaderArtifacts,
  runDevFast,
} from '../tools/dev-fast';

describe('dev-fast 读取组件检测与启动计划', () => {
  const fakeRepoRoot = resolve('mock-zaiji-repo');
  const expectedDir = resolve(fakeRepoRoot, 'crates/live-reader/target/release');

  it('4 个必需读取组件全部存在时跳过 build:reader 并直接启动 tauri dev', () => {
    const existing = new Set(
      REQUIRED_READER_ARTIFACTS.map((artifact) => join(expectedDir, artifact)),
    );
    const status = checkReaderArtifacts(fakeRepoRoot, (filePath) => existing.has(filePath));
    expect(status.ready).toBe(true);
    expect(status.present).toEqual([...REQUIRED_READER_ARTIFACTS]);
    expect(status.missing).toEqual([]);

    const plan = buildDevFastPlan(fakeRepoRoot, (filePath) => existing.has(filePath));
    expect(plan.skipReaderBuild).toBe(true);
    expect(plan.steps).toEqual([
      {
        label: 'tauri dev',
        args: ['--dir', 'apps/desktop', 'tauri', 'dev', '--', '--locked'],
      },
    ]);
  });

  it.each(REQUIRED_READER_ARTIFACTS)(
    '缺失必需读取组件 %s 时自动触发 build:reader 再启动 tauri dev',
    (missingArtifact) => {
      const existing = new Set(
        REQUIRED_READER_ARTIFACTS.filter((artifact) => artifact !== missingArtifact).map(
          (artifact) => join(expectedDir, artifact),
        ),
      );
      const status = checkReaderArtifacts(fakeRepoRoot, (filePath) => existing.has(filePath));
      expect(status.ready).toBe(false);
      expect(status.missing).toEqual([missingArtifact]);
      expect(status.present).toHaveLength(REQUIRED_READER_ARTIFACTS.length - 1);

      const plan = buildDevFastPlan(fakeRepoRoot, (filePath) => existing.has(filePath));
      expect(plan.skipReaderBuild).toBe(false);
      expect(plan.steps.map((step) => step.label)).toEqual(['build:reader', 'tauri dev']);
      expect(plan.steps[0]?.args).toEqual(['build:reader']);
    },
  );

  it('runDevFast 在组件齐备时仅调用一次 tauri dev 并输出中文跳过提示', async () => {
    const logs: string[] = [];
    const runStep = vi.fn(async () => undefined);

    const plan = await runDevFast({
      repoRoot: fakeRepoRoot,
      fileExists: () => true,
      runStep,
      log: (message) => logs.push(message),
    });

    expect(plan.skipReaderBuild).toBe(true);
    expect(runStep).toHaveBeenCalledTimes(1);
    expect(runStep).toHaveBeenCalledWith(
      { label: 'tauri dev', args: ['--dir', 'apps/desktop', 'tauri', 'dev', '--', '--locked'] },
      fakeRepoRoot,
    );
    expect(logs[0]).toContain('跳过 pnpm build:reader');
  });

  it('runDevFast 在组件缺失时顺序执行 build:reader 与 tauri dev，构建失败则中止', async () => {
    const executed: string[] = [];
    const logs: string[] = [];

    const plan = await runDevFast({
      repoRoot: fakeRepoRoot,
      fileExists: () => false,
      runStep: async (step) => {
        executed.push(step.label);
      },
      log: (message) => logs.push(message),
    });

    expect(plan.skipReaderBuild).toBe(false);
    expect(executed).toEqual(['build:reader', 'tauri dev']);
    expect(logs[0]).toContain('缺失读取组件');

    const failExecuted: string[] = [];
    await expect(
      runDevFast({
        repoRoot: fakeRepoRoot,
        fileExists: () => false,
        runStep: async (step) => {
          failExecuted.push(step.label);
          throw new Error('构建失败');
        },
        log: () => undefined,
      }),
    ).rejects.toThrow('构建失败');
    expect(failExecuted).toEqual(['build:reader']);
  });
});

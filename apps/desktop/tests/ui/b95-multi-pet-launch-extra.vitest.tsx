/** @file 补齐 batch-create-processes、initialize-single-window 与 useMultiLaunchLayout 边界分支。 */
import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const launchMocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  waitForInstance: vi.fn(async () => true),
  initializeWindow: vi.fn(async () => ({ visible: true, ready: true, error: null })),
  useMultiLaunch: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: launchMocks.invoke }));
vi.mock('../../src/features/multi-launch/services/wait-for-instance', () => ({
  waitForInstance: launchMocks.waitForInstance,
}));
vi.mock('../../src/features/multi-launch/services/initialize-window', () => ({
  initializeWindow: launchMocks.initializeWindow,
}));
vi.mock('../../src/features/multi-launch/hooks/useMultiLaunch', () => ({
  useMultiLaunch: (...args: unknown[]) => launchMocks.useMultiLaunch(...args),
}));

import { useMultiLaunchLayout } from '../../src/features/multi-launch/hooks/useMultiLaunchLayout';
import type { LaunchOptions } from '../../src/features/multi-launch/hooks/useLaunchActions';
import type { useLaunchProgress } from '../../src/features/multi-launch/hooks/useLaunchProgress';
import type { useWindowLayout } from '../../src/features/multi-launch/hooks/useWindowLayout';
import type { LaunchExperiments } from '../../src/features/multi-launch/model/launch-experiments';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';
import { createBatchProcesses } from '../../src/features/multi-launch/services/batch-create-processes';
import { initializeSingleWindow } from '../../src/features/multi-launch/services/initialize-single-window';
import { loadLaunchExperiments } from '../../src/features/multi-launch/services/launch-experiments';
import { loadLaunchPerformance } from '../../src/features/multi-launch/services/launch-performance';

const profile: WindowProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  title: '一窗',
  width: 800,
  height: 600,
  x: 0,
  y: 0,
  selected: true,
};

const basePerf = loadLaunchPerformance();
const legacyExp: LaunchExperiments = {
  ...loadLaunchExperiments(),
  nativeCreation: false,
  nativePipeline: false,
  earlyPlacement: false,
  prefetchMiB: 0,
  groupSize: 2,
  staggerMs: 0,
  priority: 'normal',
};

const progress: ReturnType<typeof useLaunchProgress> = {
  progress: null,
  begin: vi.fn(),
  update: vi.fn(),
  finish: vi.fn(),
};

beforeEach(() => {
  launchMocks.invoke.mockReset();
  launchMocks.waitForInstance.mockReset().mockResolvedValue(true);
  launchMocks.initializeWindow
    .mockReset()
    .mockResolvedValue({ visible: true, ready: true, error: null });
  launchMocks.useMultiLaunch.mockReset();
});

describe('b95 batch-create-processes、initialize-single-window 与 useMultiLaunchLayout 分支', () => {
  it('覆盖已运行状态回写、准备返回值无效、非法 pid 与中途取消分支', async () => {
    const setStates = vi.fn();
    const options = {
      saved: { root: 'C:\\yys', profiles: [profile] },
      accounts: [],
      highDpi: false,
      sized: { current: {} },
      setStates,
    } as unknown as LaunchOptions;

    const runBatch = (tok: string, cancelled = () => false) =>
      createBatchProcesses(options, [profile], progress, tok, cancelled, basePerf, legacyExp);

    // 1) 已运行窗口走 setStates 更新回调并跳过启动。
    launchMocks.invoke.mockResolvedValueOnce({ pid: 99, running: true });
    const r1 = await runBatch('tok-1');
    expect(r1.entries).toEqual([]);
    const updater = setStates.mock.calls[0][0] as (
      prev: Record<string, unknown>,
    ) => Record<string, unknown>;
    expect(updater({})[profile.id]).toEqual({ pid: 99, running: true });

    // 2) instance_status 后取消。
    let cancelStep = 0;
    launchMocks.invoke.mockResolvedValueOnce({ pid: null, running: false });
    await runBatch('tok-2', () => ++cancelStep >= 2);

    // 3) begin_launch_batch 返回非 true 抛错。
    launchMocks.invoke
      .mockResolvedValueOnce({ pid: null, running: false })
      .mockResolvedValueOnce(false);
    expect((await runBatch('tok-3')).failures[0]).toContain('批量启动准备结果无效');

    // 4) begin_launch_batch 后取消。
    let c4 = 0;
    launchMocks.invoke
      .mockResolvedValueOnce({ pid: null, running: false })
      .mockResolvedValueOnce(true);
    await runBatch('tok-4', () => ++c4 >= 3);

    // 5) launch_instance 返回非法 pid 抛错。
    launchMocks.invoke
      .mockResolvedValueOnce({ pid: null, running: false })
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(0);
    expect((await runBatch('tok-5')).failures[0]).toContain('未获取到游戏进程');
  });

  it('覆盖 initializeSingleWindow 原生/回退通道及 useMultiLaunchLayout 全部委托回调', async () => {
    const nativeRes = await initializeSingleWindow(
      profile,
      basePerf,
      { monitorId: 'm1', x: 0, y: 0, width: 800, height: 600 },
      undefined,
      { ...legacyExp, nativePipeline: true, earlyPlacement: false },
    );
    expect(nativeRes.ready).toBe(true);
    expect(launchMocks.initializeWindow).toHaveBeenCalledWith(
      profile,
      basePerf,
      undefined,
      undefined,
      undefined,
      undefined,
    );

    launchMocks.invoke.mockResolvedValueOnce(null);
    const nullResize = await initializeSingleWindow(
      profile,
      basePerf,
      undefined,
      undefined,
      legacyExp,
    );
    expect(nullResize.ready).toBe(false);
    expect(nullResize.error).toContain('窗口尚未准备好');

    launchMocks.invoke.mockResolvedValueOnce({ width: 800, height: 600 });
    const okResize = await initializeSingleWindow(
      profile,
      basePerf,
      undefined,
      undefined,
      legacyExp,
    );
    expect(okResize).toEqual({ visible: true, ready: true, error: null });

    const layout = {
      arrangeReady: vi.fn(async () => true),
      startupPlacements: vi.fn(() => []),
      startupTiming: { current: { delayMs: 0 } },
      captureStartup: vi.fn(() => ({ version: 1 })),
    } as unknown as ReturnType<typeof useWindowLayout>;
    launchMocks.useMultiLaunch.mockImplementation(
      (
        arrange: (p: WindowProfile[]) => Promise<boolean>,
        _accounts: unknown[],
        placements: (p: WindowProfile[]) => unknown[],
        timing: () => unknown,
        capture: () => unknown,
      ) => {
        void arrange([profile]);
        placements([profile]);
        timing();
        capture();
        return { ok: true };
      },
    );
    const { result } = renderHook(() => useMultiLaunchLayout(layout, []));
    expect(result.current).toEqual({ ok: true });
    expect(layout.arrangeReady).toHaveBeenCalledWith([profile]);
    expect(layout.startupPlacements).toHaveBeenCalledWith([profile]);
    expect(layout.captureStartup).toHaveBeenCalledTimes(1);
  });
});

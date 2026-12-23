/** @file 覆盖批量启动编排与后台窗口标题同步服务中未命中的分支。 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const createBatchProcessesMock = vi.fn();
const prepareBatchWindowsMock = vi.fn();
const saveLaunchTimingMock = vi.fn();
const probeLaunchNetworkMock = vi.fn();
const readPresetsStoreMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));
vi.mock('../../src/features/multi-launch/services/batch-create-processes', () => ({
  createBatchProcesses: (...args: unknown[]) => createBatchProcessesMock(...args),
}));
vi.mock('../../src/features/multi-launch/services/batch-window-readiness', () => ({
  prepareBatchWindows: (...args: unknown[]) => prepareBatchWindowsMock(...args),
}));
vi.mock('../../src/features/multi-launch/services/launch-timing', () => ({
  saveLaunchTiming: (...args: unknown[]) => saveLaunchTimingMock(...args),
}));
vi.mock('../../src/features/multi-launch/services/launch-network', () => ({
  probeLaunchNetwork: (...args: unknown[]) => probeLaunchNetworkMock(...args),
}));
vi.mock('../../src/features/multi-launch/services/preset-store', () => ({
  readPresetsStore: (...args: unknown[]) => readPresetsStoreMock(...args),
}));

import type { LaunchOptions } from '../../src/features/multi-launch/hooks/useLaunchActions';
import type { useLaunchProgress } from '../../src/features/multi-launch/hooks/useLaunchProgress';
import type { MultiAccount } from '../../src/features/multi-launch/model/multi-account-types';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';
import { syncBackgroundWindowTitles } from '../../src/features/multi-launch/services/background-window-titles';
import { launchBatch } from '../../src/features/multi-launch/services/batch-launch';
import { parseLaunchExperiments } from '../../src/features/multi-launch/services/launch-experiments';

/** 构造窗口配置。@param id 窗口标识。@param overrides 覆盖字段。@returns 窗口配置。 */
function makeProfile(id: string, overrides: Partial<WindowProfile> = {}): WindowProfile {
  return { id, title: '', width: 800, height: 600, x: 0, y: 0, selected: true, ...overrides };
}

/** 构造进度控制器桩。@returns 进度桩对象。 */
function makeProgress(): ReturnType<typeof useLaunchProgress> {
  return { progress: null, begin: vi.fn(), update: vi.fn(), finish: vi.fn() };
}

/** 构造批量启动选项。@param overrides 覆盖字段。@returns 启动选项。 */
function makeLaunchOptions(overrides: Partial<LaunchOptions> = {}): LaunchOptions {
  return {
    saved: { root: 'D:\\YYS', profiles: [makeProfile('w1')] },
    highDpi: false,
    accounts: [],
    initializing: { current: new Set<string>() },
    sized: { current: {} },
    setBusy: vi.fn(),
    setError: vi.fn(),
    setMessage: vi.fn(),
    setStates: vi.fn(),
    experiments: {
      ...parseLaunchExperiments(null),
      prefetchMiB: 0,
      earlyPlacement: false,
      nativePipeline: false,
    },
    ...overrides,
  };
}

beforeEach(() => {
  invokeMock.mockReset();
  createBatchProcessesMock.mockReset();
  prepareBatchWindowsMock.mockReset();
  saveLaunchTimingMock.mockReset();
  probeLaunchNetworkMock.mockReset().mockResolvedValue(undefined);
  readPresetsStoreMock.mockReset();
});

describe('launchBatch 分支覆盖', () => {
  it('覆盖空根目录/空勾选拦阻、已取消提示与全部已运行提示', async () => {
    const emptyOpts = makeLaunchOptions({ saved: { root: '   ', profiles: [] } });
    await launchBatch(emptyOpts, makeProgress(), { current: false });
    expect(emptyOpts.setError).toHaveBeenCalledWith('请选择游戏根目录并勾选窗口。');

    const cancelledRef = { current: false };
    createBatchProcessesMock.mockImplementationOnce(async () => {
      cancelledRef.current = true;
      return { entries: [], failures: [], needsCleanup: false, restartRequired: false };
    });
    const cancelOpts = makeLaunchOptions();
    await launchBatch(cancelOpts, makeProgress(), cancelledRef);
    expect(cancelOpts.setMessage).toHaveBeenCalledWith('已取消启动。');

    createBatchProcessesMock.mockResolvedValueOnce({
      entries: [],
      failures: [],
      needsCleanup: false,
      restartRequired: false,
    });
    const runningOpts = makeLaunchOptions();
    await launchBatch(runningOpts, makeProgress(), { current: false });
    expect(runningOpts.setMessage).toHaveBeenCalledWith('勾选的窗口均已运行，无需启动。');
  });

  it('覆盖主流程抛错、批次清理失败、零可见窗口跳过排列与缺省计时回退', async () => {
    const prevCores = Object.getOwnPropertyDescriptor(navigator, 'hardwareConcurrency');
    Object.defineProperty(navigator, 'hardwareConcurrency', { configurable: true, value: 0 });
    try {
      createBatchProcessesMock.mockRejectedValueOnce(new Error('准备阶段崩塌'));
      const failOpts = makeLaunchOptions();
      await launchBatch(failOpts, makeProgress(), { current: false });
      expect(failOpts.setError).toHaveBeenCalledWith(expect.stringContaining('准备阶段崩塌'));

      const profile = makeProfile('w1');
      createBatchProcessesMock.mockResolvedValueOnce({
        entries: [{ profile, pid: 100 }],
        failures: [],
        needsCleanup: true,
        restartRequired: false,
      });
      prepareBatchWindowsMock.mockResolvedValueOnce({
        visible: 0,
        ready: 0,
        waitMs: 5,
        resizeMs: 0,
        pipelineMs: 5,
        windowTimings: [{ id: 'w1', visible: false, ready: false }],
        waitFailures: [],
        sizeFailures: [],
      });
      invokeMock.mockRejectedValueOnce(new Error('清理失败'));
      const onWindowReady = vi.fn();
      const zeroVisOpts = makeLaunchOptions({ onWindowReady });
      await launchBatch(zeroVisOpts, makeProgress(), { current: false });
      expect(onWindowReady).not.toHaveBeenCalled();
      expect(zeroVisOpts.setError).toHaveBeenCalledWith(expect.stringContaining('批次清理失败'));

      createBatchProcessesMock.mockResolvedValueOnce({
        entries: [{ profile, pid: 101 }],
        failures: [],
        needsCleanup: false,
        restartRequired: false,
      });
      prepareBatchWindowsMock.mockResolvedValueOnce({
        visible: 1,
        ready: 1,
        waitMs: 5,
        resizeMs: 5,
        pipelineMs: 10,
        windowTimings: [{ id: 'w1', visible: true, ready: true }],
        waitFailures: [],
        sizeFailures: [],
      });
      await launchBatch(makeLaunchOptions(), makeProgress(), { current: false });
      expect(saveLaunchTimingMock).toHaveBeenLastCalledWith(
        expect.objectContaining({ firstVisibleMs: 0, allVisibleMs: 0, allReadyMs: 0 }),
      );
    } finally {
      if (prevCores) Object.defineProperty(navigator, 'hardwareConcurrency', prevCores);
    }
  });
});

describe('syncBackgroundWindowTitles 分支覆盖', () => {
  it('覆盖活动方案排序、重复窗口去重、未运行跳过与异常告警按 isCurrent 门控', async () => {
    const shared = makeProfile('w-shared', { accountId: 'acc-1' });
    const idleWin = makeProfile('w-idle', { accountId: 'acc-2' });
    readPresetsStoreMock.mockReturnValue({
      activeId: 'p-active',
      presets: [
        { id: 'p-other', profiles: [shared, idleWin] },
        { id: 'p-active', profiles: [shared] },
        { id: 'p-third', profiles: [idleWin] },
      ],
    });
    const accounts: MultiAccount[] = [
      {
        id: 'acc-1',
        label: '大号',
        window_id: 'w-shared',
        running: true,
        role: { name: '晴明', server_id: 100, short_id: 1 },
      },
      { id: 'acc-2', label: '未运行', window_id: 'w-idle', running: false, role: null },
    ];
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      invokeMock.mockRejectedValueOnce(new Error('IPC 错误'));
      await syncBackgroundWindowTitles(accounts, () => true);
      expect(String(warnSpy.mock.calls[0]?.[0])).toContain('MULTI_WINDOW_TITLE_SYNC_FAIL');
      expect(warnSpy.mock.calls[0]?.[1]).toEqual({ windowId: 'w-shared', reason: 'IPC 错误' });
      warnSpy.mockClear();
      let current = true;
      invokeMock.mockImplementationOnce(
        () => ((current = false), Promise.reject(new Error('过期'))),
      );
      await syncBackgroundWindowTitles(accounts, () => current);
      expect(warnSpy).not.toHaveBeenCalled();
    } finally {
      warnSpy.mockRestore();
    }
  });
});

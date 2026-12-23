// @vitest-environment jsdom
/** @file 覆盖多开方案异步执行器 preset-actions 的显示器校验、启动、重排与关闭分支。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LayoutMonitor } from '../../src/features/multi-launch/model/layout-types';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import {
  executePresetArrange,
  executePresetClose,
  executePresetLaunch,
  resolvePresetMonitor,
  type PresetActionContext,
} from '../../src/features/multi-launch/services/preset-actions';
import { writeSharedGameRoot } from '../../src/features/multi-launch/services/preset-store';

/** 隔离 Tauri 命令、批量启动与收尾布局模块，覆盖执行器编排逻辑。 */
const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  launchBatch: vi.fn(),
  completeStartupLayout: vi.fn(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('../../src/features/multi-launch/services/batch-launch', () => ({
  launchBatch: (...args: unknown[]) => mocks.launchBatch(...args),
}));
vi.mock('../../src/features/multi-launch/services/startup-layout', () => ({
  completeStartupLayout: (...args: unknown[]) => mocks.completeStartupLayout(...args),
}));

const monitorPrimary: LayoutMonitor = {
  id: '\\\\.\\DISPLAY1',
  primary: true,
  screen_left: 0,
  screen_top: 0,
  screen_width: 1920,
  screen_height: 1080,
  left: 0,
  top: 0,
  width: 1920,
  height: 1040,
};
const profile1 = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '大号',
  width: 960,
  height: 540,
  x: 0,
  y: 0,
};
const profile2 = {
  id: '22222222-2222-4222-8222-222222222222',
  selected: true,
  title: '小号',
  width: 960,
  height: 540,
  x: 960,
  y: 0,
};
const basePreset: MultiPreset = {
  id: 'preset-main',
  name: '魂土双开',
  pinned: true,
  updatedAt: 100,
  monitorId: '',
  layout: { mode: 'grid', columns: 2, gap: 4, margin: 4 },
  profiles: [profile1, profile2],
};

/** 构造可断言的动作上下文。@param overrides 覆盖项。@returns 上下文对象。 */
function makeContext(overrides: Partial<PresetActionContext> = {}): PresetActionContext {
  return {
    accounts: [],
    monitors: [monitorPrimary],
    states: {},
    sized: { current: {} },
    initializing: { current: new Set() },
    cancelBatch: { current: false },
    launching: { progress: null, begin: vi.fn(), update: vi.fn(), finish: vi.fn() },
    setStates: vi.fn(),
    setError: vi.fn(),
    setMessage: vi.fn(),
    setBusy: vi.fn(),
    refreshMonitors: vi.fn(async () => [monitorPrimary]),
    ...overrides,
  };
}

describe('preset-actions 执行器全分支覆盖', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
    mocks.launchBatch.mockReset();
    mocks.completeStartupLayout.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('resolvePresetMonitor 覆盖无屏、离线、精确匹配与主屏回退', () => {
    expect(resolvePresetMonitor(basePreset, [])).toEqual({
      error: '未检测到可用显示器，请稍后重试。',
    });
    expect(
      resolvePresetMonitor({ ...basePreset, monitorId: '\\\\.\\DISPLAY9' }, [monitorPrimary]),
    ).toEqual({ error: '原显示器已断开，请前往多开窗口页重新选择显示器。' });
    expect(
      resolvePresetMonitor({ ...basePreset, monitorId: monitorPrimary.id }, [monitorPrimary]),
    ).toEqual({ monitor: monitorPrimary });
    expect(resolvePresetMonitor(basePreset, [{ ...monitorPrimary, primary: false }])).toEqual({
      monitor: { ...monitorPrimary, primary: false },
    });
  });

  it('executePresetLaunch 覆盖未配目录、无勾选窗、离线报错与成功启动收尾回调', async () => {
    const ctxNoRoot = makeContext();
    await executePresetLaunch(basePreset, ctxNoRoot);
    expect(ctxNoRoot.setError).toHaveBeenCalledWith('请先前往「多开窗口」配置游戏安装目录。');

    writeSharedGameRoot('D:\\Onmyoji');
    const ctxNoSelect = makeContext();
    await executePresetLaunch(
      { ...basePreset, profiles: [{ ...profile1, selected: false }] },
      ctxNoSelect,
    );
    expect(ctxNoSelect.setError).toHaveBeenCalledWith('当前方案没有勾选需要启动的窗口。');

    const ctxOffline = makeContext({ monitors: [], refreshMonitors: vi.fn(async () => []) });
    await executePresetLaunch(basePreset, ctxOffline);
    expect(ctxOffline.setError).toHaveBeenCalledWith('未检测到可用显示器，请稍后重试。');

    localStorage.setItem('pinganchong-multi-high-dpi', 'off');
    mocks.completeStartupLayout.mockResolvedValue({ timing: { mode: 'native', totalMs: 42 } });
    mocks.launchBatch.mockImplementation(async (options) => {
      options.setBusy('batch');
      options.setBusy('');
      expect(options.highDpi).toBe(false);
      expect(options.startupPlacements(basePreset.profiles)).toBeDefined();
      expect(await options.onWindowReady(basePreset.profiles)).toBe(true);
      expect(options.readLayoutTiming()).toEqual({ mode: 'native', totalMs: 42 });
    });
    const ctxOk = makeContext();
    await executePresetLaunch(basePreset, ctxOk);
    expect(mocks.launchBatch).toHaveBeenCalledOnce();
    expect(ctxOk.setBusy).toHaveBeenCalledWith('launch');

    const ctxPartial = makeContext({ states: { [profile1.id]: { pid: 10, running: true } } });
    mocks.launchBatch.mockImplementation(async (options) => {
      expect(options.startupPlacements(basePreset.profiles)).toEqual({});
    });
    await executePresetLaunch(basePreset, ctxPartial);
  });

  it('executePresetArrange 与 executePresetClose 覆盖空运行、异常及强关/软关分支', async () => {
    const ctxEmpty = makeContext();
    expect(await executePresetArrange(basePreset, ctxEmpty)).toBe(false);
    expect(ctxEmpty.setError).toHaveBeenCalledWith('当前方案没有正在运行的勾选窗口。');

    const runningStates = {
      [profile1.id]: { pid: 11, running: true },
      [profile2.id]: { pid: 12, running: true },
    };
    const ctxOffline = makeContext({
      states: runningStates,
      monitors: [],
      refreshMonitors: vi.fn(async () => []),
    });
    expect(await executePresetArrange(basePreset, ctxOffline)).toBe(false);

    mocks.invoke.mockResolvedValueOnce(2);
    const ctxCustom = makeContext({ states: runningStates });
    const customPreset: MultiPreset = {
      ...basePreset,
      layout: { mode: 'custom', columns: 2, gap: 12, margin: 12 },
    };
    expect(await executePresetArrange(customPreset, ctxCustom)).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith(
      'arrange_instances',
      expect.objectContaining({ gap: 0, margin: 0 }),
    );

    mocks.invoke.mockRejectedValueOnce(new Error('arrange boom'));
    expect(await executePresetArrange(basePreset, ctxCustom)).toBe(false);
    expect(ctxCustom.setError).toHaveBeenCalledWith(expect.stringContaining('排列失败'));

    await executePresetClose(basePreset, true, makeContext());
    const ctxClose = makeContext({ states: runningStates });
    mocks.invoke.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('denied'));
    await executePresetClose(basePreset, true, ctxClose);
    expect(ctxClose.setMessage).toHaveBeenCalledWith('已关闭「魂土双开」的 1 个窗口。');
    expect(ctxClose.setError).toHaveBeenCalledWith('1 个窗口关闭失败：Error: denied');

    mocks.invoke.mockResolvedValueOnce(undefined);
    await executePresetClose(
      basePreset,
      false,
      makeContext({ states: { [profile1.id]: { pid: 11, running: true } } }),
    );
    expect(mocks.invoke).toHaveBeenLastCalledWith('close_instance', { id: profile1.id });
  });
});

// @vitest-environment jsdom
/** @file 补齐 useMultiLaunch、preset-persistence 与 useLaunchActions 的剩余边界覆盖。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useLaunchActions } from '../../src/features/multi-launch/hooks/useLaunchActions';
import { useMultiLaunch } from '../../src/features/multi-launch/hooks/useMultiLaunch';
import { loadLaunchExperiments } from '../../src/features/multi-launch/services/launch-experiments';
import { parseStoredPresets } from '../../src/features/multi-launch/services/preset-persistence';
import { writeSharedGameRoot } from '../../src/features/multi-launch/services/preset-store';
import type { WindowProfile } from '../../src/features/multi-launch/model/window-types';

/** 隔离 Tauri 命令、Channel 与单窗初始化，覆盖异常与流式更新阶段分支。 */
const mocks = vi.hoisted(() => ({
  invoke: vi.fn<(cmd: string, args?: Record<string, unknown>) => Promise<unknown>>(),
  initializeSingleWindow: vi.fn(),
  lastChannel: undefined as { onmessage?: (value: unknown) => void } | undefined,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: mocks.invoke,
  Channel: class MockChannel {
    onmessage?: (value: unknown) => void;
    constructor() {
      mocks.lastChannel = this;
    }
  },
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: vi.fn(async () => () => {}) }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn(async () => null) }));
vi.mock('../../src/features/multi-launch/services/initialize-single-window', () => ({
  initializeSingleWindow: (...args: unknown[]) => mocks.initializeSingleWindow(...args),
}));

const p1: WindowProfile = {
  id: '11111111-1111-4111-8111-111111111111',
  selected: true,
  title: '窗口1',
  width: 960,
  height: 540,
  x: 0,
  y: 0,
};

describe('preset-persistence 异常结构与非法窗口条目回退', () => {
  beforeEach(() => localStorage.clear());

  it('覆盖旧布局损坏、非法根类型、空方案列表与损坏窗口字段过滤', () => {
    localStorage.setItem('pinganchong-multi-layout-v1', '{bad');
    expect(parseStoredPresets().presets[0]?.layout.mode).toBe('grid');

    for (const raw of [
      '123',
      JSON.stringify({ version: 2, presets: [] }),
      '{broken',
      JSON.stringify({ version: 1, activeId: 'x', presets: [null] }),
    ]) {
      localStorage.setItem('zaiji-multi-presets-v1', raw);
      expect(parseStoredPresets().presets[0]?.name).toBe('默认方案');
    }

    localStorage.setItem(
      'zaiji-multi-presets-v1',
      JSON.stringify({
        version: 1,
        activeId: 'p1',
        presets: [
          null,
          {
            id: 'p1',
            name: '方案1',
            pinned: false,
            updatedAt: 1,
            layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
            monitorId: '',
            profiles: [null, { id: 'bad-id' }, { id: p1.id, accountId: 'bad-acc' }, p1],
          },
        ],
      }),
    );
    expect(parseStoredPresets().presets[0]?.profiles).toHaveLength(1);
  });
});

describe('useMultiLaunch 存储异常、运行中禁绑与提前定位禁用分支', () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.invoke.mockReset();
  });
  afterEach(() => vi.restoreAllMocks());

  it('覆盖存储读写报错、未确认态改绑拦截及运行中跳过提前定位', async () => {
    const origGet = Storage.prototype.getItem;
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(function (
      this: Storage,
      key: string,
    ) {
      if (key === 'pinganchong-multi-high-dpi') throw new Error('storage read fail');
      return origGet.call(this, key);
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage write fail');
    });
    mocks.invoke.mockResolvedValue({ pid: 100, running: true });
    const { result, unmount } = renderHook(() => useMultiLaunch());
    expect(result.current.highDpi).toBe(true);
    expect(result.current.error).toContain('无法保存');
    act(() => result.current.add(1));
    expect(result.current.error).toContain('无法保存窗口配置');
    unmount();
    getSpy.mockRestore();
    setSpy.mockRestore();
    localStorage.clear();
    mocks.invoke.mockImplementation(async (cmd) =>
      cmd === 'instance_status' ? { pid: 123, running: true } : undefined,
    );
    const session = {
      planVersion: 'v1',
      experiments: loadLaunchExperiments(),
      startupPlacements: vi.fn(() => ({ a: { monitorId: 'm', x: 0, y: 0, width: 1, height: 1 } })),
      onWindowReady: async () => true,
      readLayoutTiming: () => undefined,
    };
    const { result: runningHook } = renderHook(() =>
      useMultiLaunch(
        async () => true,
        [],
        () => ({ a: { monitorId: 'm', x: 0, y: 0, width: 1, height: 1 } }),
        undefined,
        () => ({ ...session }),
      ),
    );
    const first = runningHook.current.saved.profiles[0];
    act(() =>
      runningHook.current.update(first.id, { accountId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa' }),
    );
    expect(runningHook.current.error).toBe('请先关闭窗口并等待状态确认，再更换绑定。');

    await waitFor(() => expect(runningHook.current.states[first.id]?.running).toBe(true));
    act(() => writeSharedGameRoot('D:\\YYS'));
    await act(async () => {
      await runningHook.current.start(first);
    });
    expect(runningHook.current.message).toBe('窗口已在运行，无需启动。');
  });
});

describe('useLaunchActions 初始化重入保护、桌面通道进度与不可见报错', () => {
  beforeEach(() => {
    mocks.invoke.mockReset();
    mocks.initializeSingleWindow.mockReset();
    mocks.lastChannel = undefined;
  });
  afterEach(() => vi.unstubAllGlobals());

  it('覆盖 initializing 防重入、桌面端 Channel 阶段回传与窗口未出现抛错', async () => {
    vi.stubGlobal('__TAURI_INTERNALS__', {});
    const setError = vi.fn();
    const setMessage = vi.fn();
    const initializing = { current: new Set<string>(['busy']) };
    const baseOpts = {
      saved: { root: 'D:\\YYS', profiles: [p1] },
      highDpi: true,
      sized: { current: {} },
      initializing,
      setStates: vi.fn(),
      setError,
      setBusy: vi.fn(),
      setMessage,
      onWindowReady: async () => true,
      accounts: [],
    };
    const { result } = renderHook(() => useLaunchActions(baseOpts));
    await act(async () => result.current.start(p1));
    expect(mocks.invoke).not.toHaveBeenCalled();

    initializing.current.clear();
    mocks.invoke
      .mockResolvedValueOnce({ pid: null, running: false })
      .mockImplementationOnce(async () => {
        mocks.lastChannel?.onmessage?.('checking');
        mocks.lastChannel?.onmessage?.('unknown');
        return 7001;
      });
    mocks.initializeSingleWindow.mockResolvedValueOnce({
      visible: false,
      ready: false,
      error: null,
    });
    await act(async () => result.current.start(p1));
    expect(setError).toHaveBeenCalledWith('Error: 游戏窗口未出现。');

    mocks.invoke.mockResolvedValueOnce({ pid: null, running: false }).mockResolvedValueOnce(7002);
    mocks.initializeSingleWindow.mockResolvedValueOnce({
      visible: true,
      ready: false,
      error: 'size drift',
    });
    await act(async () => result.current.start(p1));
    expect(setMessage).toHaveBeenCalledWith('窗口已应用排列方案，尺寸未确认，请查看尺寸错误。');
  });
});

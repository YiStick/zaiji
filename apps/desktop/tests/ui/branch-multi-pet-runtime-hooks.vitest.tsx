/** @file 覆盖 usePresetRuntime 与 useMultiAccounts 的轮询互斥、卸载与忙碌保护分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const listenMock = vi.fn();
const useLaunchWorkloadMock = vi.fn();
const executePresetLaunchMock = vi.fn();
const executePresetArrangeMock = vi.fn();
const executePresetCloseMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));
vi.mock('@tauri-apps/api/event', () => ({
  listen: (...args: unknown[]) => listenMock(...args),
}));
vi.mock('../../src/shared/hooks/useLaunchWorkload', () => ({
  useLaunchWorkload: () => useLaunchWorkloadMock(),
}));
vi.mock('../../src/features/multi-launch/services/preset-actions', () => ({
  executePresetLaunch: (...args: unknown[]) => executePresetLaunchMock(...args),
  executePresetArrange: (...args: unknown[]) => executePresetArrangeMock(...args),
  executePresetClose: (...args: unknown[]) => executePresetCloseMock(...args),
}));

import { useMultiAccounts } from '../../src/features/multi-launch/hooks/useMultiAccounts';
import { usePresetRuntime } from '../../src/features/multi-launch/hooks/usePresetRuntime';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';

/** 创建可控延迟 Promise。@returns 控制器。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** 构造测试方案。@param id 方案标识。@param winId 窗口标识。@returns 方案对象。 */
function makePreset(id: string, winId: string): MultiPreset {
  return {
    id,
    name: `方案-${id}`,
    pinned: true,
    updatedAt: 1,
    monitorId: '',
    layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
    profiles: [{ id: winId, title: '窗', width: 800, height: 600, x: 0, y: 0, selected: true }],
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  invokeMock.mockReset();
  listenMock.mockReset();
  useLaunchWorkloadMock.mockReset().mockReturnValue(false);
  executePresetLaunchMock.mockReset();
  executePresetArrangeMock.mockReset();
  executePresetCloseMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe('usePresetRuntime 分支覆盖', () => {
  it('覆盖跨方案窗口去重、轮询重入拦截、卸载中止、忙碌门控及进度透出', async () => {
    const statusDef = deferred<{ pid: number | null; running: boolean }>();
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === 'list_layout_monitors') return Promise.resolve([]);
      if (cmd === 'instance_status') return statusDef.promise;
      return Promise.resolve();
    });
    const presets = [makePreset('p1', 'w-dup'), makePreset('p2', 'w-dup')];
    const h1 = renderHook(() => usePresetRuntime(presets));
    await act(async () => {
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    });
    expect(invokeMock.mock.calls.filter(([c]) => c === 'instance_status')).toHaveLength(1);
    h1.unmount();
    await act(async () => {
      statusDef.resolve({ pid: 1, running: true });
      await Promise.resolve();
    });

    useLaunchWorkloadMock.mockReturnValue(true);
    const hBusy = renderHook(() => usePresetRuntime([makePreset('p1', 'w1')]));
    expect(hBusy.result.current.busy).toBe('launch');
    await hBusy.result.current.launchPreset(presets[0]);
    expect(await hBusy.result.current.arrangePreset(presets[0])).toBe(false);
    await hBusy.result.current.closePreset(presets[0]);
    expect(executePresetLaunchMock).not.toHaveBeenCalled();

    useLaunchWorkloadMock.mockReturnValue(false);
    invokeMock.mockResolvedValue({ pid: null, running: false });
    const launchDef = deferred<void>();
    executePresetLaunchMock.mockImplementationOnce(
      (_p: unknown, ctx: { launching: { begin: (n: number) => void } }) => {
        ctx.launching.begin(1);
        return launchDef.promise;
      },
    );
    const hProg = renderHook(() => usePresetRuntime([makePreset('p1', 'w1')]));
    let task!: Promise<void>;
    act(() => {
      task = hProg.result.current.launchPreset(presets[0]);
    });
    expect(hProg.result.current.progress?.presetId).toBe('p1');
    await act(async () => {
      launchDef.resolve();
      await task;
    });
  });
});

describe('useMultiAccounts 分支覆盖', () => {
  it('覆盖桌面监听卸载清理/失败捕获、操作期间轮询跳过、并发拦截及卸载后结算保护', async () => {
    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    const stopSpy = vi.fn();
    const listenDef = deferred<() => void>();
    const pollErrDef = deferred<unknown>();
    listenMock.mockReturnValueOnce(listenDef.promise);
    invokeMock.mockReturnValueOnce(pollErrDef.promise);

    const h1 = renderHook(() => useMultiAccounts(true));
    h1.unmount();
    await act(async () => {
      listenDef.resolve(stopSpy);
      pollErrDef.reject(new Error('late-poll'));
      await Promise.resolve();
    });
    expect(stopSpy).toHaveBeenCalledTimes(1);

    listenMock.mockRejectedValueOnce(new Error('listen-fail'));
    const saveDef = deferred<void>();
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === 'list_multi_accounts') return Promise.resolve([]);
      if (cmd === 'save_multi_account') return saveDef.promise;
      return Promise.reject(new Error('rm-fail'));
    });
    const h2 = renderHook(() => useMultiAccounts(true));
    let saveTask!: Promise<boolean>;
    act(() => {
      saveTask = h2.result.current.save('账号A', 'id-1');
    });
    expect(await h2.result.current.remove('id-1')).toBe(false);
    await act(async () => {
      vi.advanceTimersByTime(3000);
      await Promise.resolve();
    });
    h2.unmount();
    await act(async () => {
      saveDef.resolve();
      await saveTask;
    });

    const rmErrDef = deferred<void>();
    listenMock.mockResolvedValueOnce(vi.fn());
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === 'list_multi_accounts') return Promise.resolve([]);
      return rmErrDef.promise;
    });
    const h3 = renderHook(() => useMultiAccounts(true));
    let rmTask!: Promise<boolean>;
    act(() => {
      rmTask = h3.result.current.remove('id-1');
    });
    h3.unmount();
    await act(async () => {
      rmErrDef.reject(new Error('rm-err'));
      await rmTask;
    });
    expect(h3.result.current.error).toBe('');
  });
});

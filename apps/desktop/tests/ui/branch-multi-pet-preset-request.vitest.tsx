/** @file 覆盖按需加载版 usePetPresetRequest 与 pet-preset-executor 的启停、并发互斥与卸载分支。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const listenMock = vi.fn();
const notifyFeedbackMock = vi.fn();
const readPresetsStoreMock = vi.fn();
const executePresetLaunchMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({ invoke: (...args: unknown[]) => invokeMock(...args) }));
vi.mock('@tauri-apps/api/event', () => ({ listen: (...args: unknown[]) => listenMock(...args) }));
vi.mock('../../src/features/desktop-pet/services/pet-menu-actions', async (importOriginal) => {
  const original =
    await importOriginal<
      typeof import('../../src/features/desktop-pet/services/pet-menu-actions')
    >();
  return {
    ...original,
    notifyPetPresetFeedback: (...args: unknown[]) => notifyFeedbackMock(...args),
  };
});
vi.mock('../../src/features/multi-launch/services/preset-store', () => ({
  readPresetsStore: () => readPresetsStoreMock(),
}));
vi.mock('../../src/features/multi-launch/services/preset-actions', () => ({
  executePresetLaunch: (...args: unknown[]) => executePresetLaunchMock(...args),
}));

import { usePetPresetRequest } from '../../src/app/usePetPresetRequest';
import { PET_PRESET_ACTION_EVENT } from '../../src/features/desktop-pet/services/pet-menu-actions';
import type { MultiPreset } from '../../src/features/multi-launch/model/preset-types';
import { executePetPresetRequest } from '../../src/features/multi-launch/services/pet-preset-executor';

/** 创建可控延迟 Promise。@returns 控制器。 */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** 构造方案样本。@param id 标识。@returns 多开方案。 */
function makePreset(id: string): MultiPreset {
  return {
    id,
    name: '魂土',
    pinned: true,
    updatedAt: 1,
    monitorId: '',
    layout: { mode: 'grid', columns: 2, gap: 0, margin: 0 },
    profiles: [
      {
        id: '11111111-1111-4111-8111-111111111111',
        title: '1',
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        selected: true,
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        title: '2',
        width: 800,
        height: 600,
        x: 0,
        y: 0,
        selected: true,
      },
    ],
  };
}

/** 冲刷微任务队列，等待动态导入与异步回调完成。@returns 空任务。 */
async function flushMicrotasks(): Promise<void> {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

beforeEach(() => {
  invokeMock.mockReset();
  listenMock.mockReset();
  notifyFeedbackMock.mockReset().mockResolvedValue(undefined);
  readPresetsStoreMock.mockReset().mockReturnValue({ version: 1, activeId: '', presets: [] });
  executePresetLaunchMock.mockReset().mockResolvedValue(undefined);
});

afterEach(() => {
  delete (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__;
});

describe('usePetPresetRequest 与按需执行器分支覆盖', () => {
  it('覆盖空方案、并发互斥、启动兜底文案、强关保首错与卸载取消监听', async () => {
    const hEmpty = renderHook(() => usePetPresetRequest([], true));
    window.dispatchEvent(new Event(PET_PRESET_ACTION_EVENT));
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: { action: 'start', presetId: 'p1' } }),
      );
      await flushMicrotasks();
    });
    expect(notifyFeedbackMock).toHaveBeenCalledWith('error', '未找到可用的多开方案。');
    hEmpty.unmount();

    const preset = makePreset('p1');
    const launchDef = deferred<void>();
    readPresetsStoreMock.mockReturnValue({ version: 1, activeId: 'p1', presets: [preset] });
    executePresetLaunchMock.mockReturnValueOnce(launchDef.promise);

    const hFallback = renderHook(() => usePetPresetRequest([], true));
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: { action: 'start', presetId: 'p1' } }),
      );
      await flushMicrotasks();
      window.dispatchEvent(
        new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: { action: 'start', presetId: 'p1' } }),
      );
      await flushMicrotasks();
    });
    expect(notifyFeedbackMock).toHaveBeenCalledWith('info', '多开任务正在执行中，请稍候。');
    await act(async () => {
      launchDef.resolve();
      await flushMicrotasks();
    });
    expect(notifyFeedbackMock).toHaveBeenCalledWith('info', '已完成「魂土」启动操作。');
    hFallback.unmount();

    (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ = {};
    const stopSpy = vi.fn();
    const listenDef = deferred<() => void>();
    listenMock.mockReturnValueOnce(listenDef.promise);
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === 'get_launch_workload') return Promise.resolve(false);
      if (cmd === 'instance_status') return Promise.resolve({ pid: 1, running: true });
      if (cmd === 'force_close_instance') return Promise.reject(new Error('关闭拒绝'));
      return Promise.resolve();
    });
    const hDesktop = renderHook(() => usePetPresetRequest([], true));
    await act(async () => {
      window.dispatchEvent(
        new CustomEvent(PET_PRESET_ACTION_EVENT, { detail: { action: 'close', presetId: 'p1' } }),
      );
      await flushMicrotasks();
    });
    expect(notifyFeedbackMock).toHaveBeenCalledWith('error', expect.stringContaining('关闭拒绝'));

    hDesktop.unmount();
    await act(async () => {
      listenDef.resolve(stopSpy);
      await flushMicrotasks();
    });
    expect(stopSpy).toHaveBeenCalledTimes(1);
  });

  it('覆盖执行器工作负载忙碌、网页关闭、无运行窗口关闭与实时状态启动分支', async () => {
    const preset = makePreset('p1');
    readPresetsStoreMock.mockReturnValue({ version: 1, activeId: 'p1', presets: [preset] });

    invokeMock.mockResolvedValueOnce(true);
    const busyRes = await executePetPresetRequest({
      action: 'start',
      presetId: 'p1',
      accounts: [],
      desktop: true,
      onProgress: vi.fn(),
    });
    expect(busyRes).toEqual({ level: 'info', message: '多开任务正在执行中，请稍候。' });

    const webClose = await executePetPresetRequest({
      action: 'close',
      presetId: 'p1',
      accounts: [],
      desktop: false,
      onProgress: vi.fn(),
    });
    expect(webClose.message).toContain('当前没有运行中的窗口');

    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === 'get_launch_workload') return Promise.resolve(false);
      if (cmd === 'instance_status') return Promise.resolve({ pid: null, running: false });
      return Promise.resolve([]);
    });
    const idleClose = await executePetPresetRequest({
      action: 'close',
      presetId: 'p1',
      accounts: [],
      desktop: true,
      onProgress: vi.fn(),
    });
    expect(idleClose.message).toContain('当前没有运行中的窗口');
  });
});

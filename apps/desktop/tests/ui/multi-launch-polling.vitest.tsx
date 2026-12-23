/** @file 验证后台轮询只同步状态和标题，不接管启动任务或重写用户调整过的尺寸。 */
import { act, renderHook } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { useInstancePolling } from '../../src/features/multi-launch/hooks/useInstancePolling';

/** 桌面桥接替身只返回虚拟运行状态，不操作真实进程。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

it.each([false, true])('初始化保护为%s时轮询均不发送尺寸请求', async (initializing) => {
  vi.useFakeTimers();
  bridge.invoke.mockReset();
  /** options 模拟状态已返回但启动任务尚未登记尺寸代次，不能由轮询抢写。 */
  const options = {
    profiles: [{ id: 'window', title: '', width: 1280, height: 720, x: 0, y: 0, selected: true }],
    accounts: [],
    sized: { current: {} },
    initializing: { current: new Set(initializing ? ['window'] : []) },
    setStates: vi.fn(),
    setError: vi.fn(),
  };
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: 123, running: true, recovered: false };
    return true;
  });
  /** view 保存本次 Hook 实例，确保假时钟和轮询在所有退出路径都清理。 */
  const view = renderHook(() => useInstancePolling(options));
  try {
    await act(async () => vi.advanceTimersByTimeAsync(9000));
    expect(bridge.invoke).toHaveBeenCalledWith('set_instance_title', expect.anything());
    expect(options.setStates).toHaveBeenCalled();
    expect(bridge.invoke).not.toHaveBeenCalledWith('resize_instance', expect.anything());
  } finally {
    view.unmount();
    vi.useRealTimers();
  }
});

it('页面隐藏时暂停轮询、恢复可见立即补查，且进程与标题未变化时不重复同步标题', async () => {
  vi.useFakeTimers();
  bridge.invoke.mockReset();
  let hidden = false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
  const options = {
    profiles: [{ id: 'w1', title: '一队', width: 1280, height: 720, x: 0, y: 0, selected: true }],
    accounts: [],
    sized: { current: {} },
    initializing: { current: new Set<string>() },
    setStates: vi.fn(),
    setError: vi.fn(),
  };
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: 456, running: true, recovered: false };
    return true;
  });
  const view = renderHook(() => useInstancePolling(options));
  try {
    await act(async () => vi.advanceTimersByTimeAsync(9000));
    const titleCalls = bridge.invoke.mock.calls.filter(([cmd]) => cmd === 'set_instance_title');
    expect(titleCalls).toHaveLength(1);

    const statusBeforeHide = bridge.invoke.mock.calls.filter(
      ([cmd]) => cmd === 'instance_status',
    ).length;
    hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => vi.advanceTimersByTimeAsync(9000));
    const statusWhileHidden = bridge.invoke.mock.calls.filter(
      ([cmd]) => cmd === 'instance_status',
    ).length;
    expect(statusWhileHidden).toBe(statusBeforeHide);

    hidden = false;
    document.dispatchEvent(new Event('visibilitychange'));
    await act(async () => Promise.resolve());
    const statusAfterShow = bridge.invoke.mock.calls.filter(
      ([cmd]) => cmd === 'instance_status',
    ).length;
    expect(statusAfterShow).toBeGreaterThan(statusWhileHidden);
  } finally {
    hidden = false;
    view.unmount();
    vi.useRealTimers();
  }
});

/** @file 验证桌宠启动恢复不会覆盖较新事件，且卸载后正确清理迟到的监听。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useDesktopPet } from '../../src/features/desktop-pet/hooks/useDesktopPet';

/** bridge 控制启动读取和监听建立时机，不访问真实桌面窗口。 */
const bridge = vi.hoisted(() => ({
  read: vi.fn(),
  watch: vi.fn(),
  update: (value: boolean) => {
    void value;
  },
}));
vi.mock('../../src/features/desktop-pet/services/pet-bridge', () => ({
  readPetEnabled: bridge.read,
  watchPetEnabled: bridge.watch,
  writePetEnabled: vi.fn(),
}));

beforeEach(() => {
  bridge.read.mockReset();
  bridge.watch.mockReset();
  bridge.watch.mockImplementation(async (update: (value: boolean) => void) => {
    bridge.update = update;
    return vi.fn();
  });
});

it.each([false, true])('较新状态 %s 不被较旧启动结果覆盖', async (latest) => {
  /** finish 控制旧请求完成；pending 保证事件先到达。 */
  let finish: (value: boolean) => void = () => {};
  const pending = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  bridge.read.mockReturnValue(pending);
  /** view 持有真实 Hook，检查事件后的就绪状态与开关值。 */
  const view = renderHook(() => useDesktopPet());
  await waitFor(() => expect(bridge.read).toHaveBeenCalledOnce());
  act(() => bridge.update(latest));
  await act(async () => {
    finish(!latest);
    await pending;
  });
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  expect(view.result.current.enabled).toBe(latest);
  expect(view.result.current.error).toBe('');
});

it('已接收真实状态后忽略旧启动请求的失败', async () => {
  /** reject 使旧读取失败，不能覆盖已经成功同步的状态反馈。 */
  let reject: (reason: Error) => void = () => {};
  bridge.read.mockReturnValue(
    new Promise<boolean>((_resolve, fail) => {
      reject = fail;
    }),
  );
  const view = renderHook(() => useDesktopPet());
  await waitFor(() => expect(bridge.read).toHaveBeenCalledOnce());
  act(() => bridge.update(true));
  await act(async () => {
    reject(new Error('较旧的读取失败'));
  });
  await waitFor(() => expect(view.result.current.ready).toBe(true));
  expect(view.result.current.enabled).toBe(true);
  expect(view.result.current.error).toBe('');
});

it('监听尚未建立时卸载，迟到的取消函数立即执行且不继续读取', async () => {
  /** finish 放行监听注册；stop 记录真正的注销操作。 */
  let finish: (stop: () => void) => void = () => {};
  const stop = vi.fn();
  bridge.watch.mockReturnValue(
    new Promise<() => void>((resolve) => {
      finish = resolve;
    }),
  );
  const view = renderHook(() => useDesktopPet());
  view.unmount();
  await act(async () => {
    finish(stop);
  });
  expect(stop).toHaveBeenCalledOnce();
  expect(bridge.read).not.toHaveBeenCalled();
});

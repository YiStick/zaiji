/** @file 验证启动进度只反映实际就绪和最终排列。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { useMultiLaunch } from '../../src/features/multi-launch/hooks/useMultiLaunch';

/** 模拟桌面命令，等待窗口和布局时由测试控制。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
vi.mock('@tauri-apps/plugin-dialog', () => ({ open: vi.fn() }));
/** 历史接力协议通过测试替身覆盖，正式页面没有实验开关。 */
vi.mock(
  '../../src/features/multi-launch/services/launch-experiments',
  async () => import('../helpers/legacy-launch-experiments'),
);

/** 旧接力协议作为实验回退保留独立回归。 */
beforeEach(() =>
  localStorage.setItem(
    'pinganchong-launch-experiments-v1',
    JSON.stringify({ nativePipeline: false, nativeCreation: false }),
  ),
);

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it('窗口就绪和最终排列分别推进进度，排列失败不会显示成功', async () => {
  vi.useFakeTimers();
  /** 保存一个待启动窗口，确保队列有实际任务。 */
  const id = '11111111-1111-4111-8111-111111111111';
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'E:\\游戏',
      profiles: [{ id, selected: true, title: '', width: 1280, height: 720, x: 0, y: 0 }],
    }),
  );
  bridge.invoke.mockImplementation((command: string) =>
    Promise.resolve(
      command === 'instance_status'
        ? { pid: null, running: false }
        : command === 'launch_instance'
          ? 123
          : command === 'resize_instance'
            ? { client_width: 1278, client_height: 720 }
            : true,
    ),
  );
  /** 每次布局手动完成，以观察窗口就绪与最终排列之间的状态。 */
  const pending: Array<(success: boolean) => void> = [];
  const arrange = vi.fn(() => new Promise<boolean>((resolve) => pending.push(resolve)));
  const { result } = renderHook(() => useMultiLaunch(arrange));
  act(() => {
    void result.current.startAll();
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1200);
  });
  expect(result.current.progress).toMatchObject({
    total: 1,
    ready: 1,
    stage: '最终排列',
    layoutDone: false,
  });
  expect(arrange).toHaveBeenCalledTimes(1);
  expect(bridge.invoke).toHaveBeenCalledWith(
    'resize_instance',
    expect.objectContaining({ starting: true }),
  );
  await act(async () => {
    pending.shift()?.(false);
  });
  expect(result.current.progress).toBeNull();
  expect(result.current.message).toContain('自动排列未完成');
});

it.each(['启动中', '排列完成后'])(
  '旧的未运行查询在%s返回后，不会触发第二次尺寸初始化',
  async (phase) => {
    vi.useFakeTimers();
    /** 单窗口按原坐标重启，模拟启动前发出的状态查询晚于新进程返回。 */
    const id = '11111111-1111-4111-8111-111111111111';
    localStorage.setItem(
      'pinganchong-multi-v1',
      JSON.stringify({
        root: 'game',
        profiles: [{ id, selected: true, title: '', width: 1280, height: 720, x: 100, y: 200 }],
      }),
    );
    /** 两个闸门分别控制旧状态结果和新窗口出现的时间。 */
    let staleResult: ((value: { pid: null; running: false }) => void) | undefined;
    let windowReady: ((value: boolean) => void) | undefined;
    let statusCalls = 0;
    const stale = new Promise((resolve) => {
      staleResult = resolve;
    });
    const appeared = new Promise((resolve) => {
      windowReady = resolve;
    });
    bridge.invoke.mockReset();
    bridge.invoke.mockImplementation((command: string) => {
      if (command === 'instance_status') {
        statusCalls += 1;
        return statusCalls === 1
          ? stale
          : Promise.resolve(
              statusCalls === 2 ? { pid: null, running: false } : { pid: 123, running: true },
            );
      }
      if (command === 'wait_instance_window') return appeared;
      return Promise.resolve(
        command === 'launch_instance'
          ? 123
          : command === 'resize_instance'
            ? { client_width: 1280, client_height: 720 }
            : true,
      );
    });
    const arrange = vi.fn().mockResolvedValue(true);
    const { result } = renderHook(() => useMultiLaunch(arrange));
    act(() => {
      void result.current.startAll();
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
    });
    if (phase === '启动中')
      await act(async () => {
        staleResult?.({ pid: null, running: false });
      });
    await act(async () => {
      windowReady?.(true);
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(arrange).toHaveBeenCalledTimes(1);
    if (phase === '排列完成后')
      await act(async () => {
        staleResult?.({ pid: null, running: false });
      });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(4000);
    });
    expect(bridge.invoke.mock.calls.filter((call) => call[0] === 'resize_instance')).toHaveLength(
      1,
    );
  },
);

it('单窗口尺寸失败仍按保存的预览坐标执行排列并保留尺寸错误', async () => {
  vi.useFakeTimers();
  /** 尺寸异常与位置排列分别报告，不能在出现主窗口后直接中断收尾。 */
  const id = '11111111-1111-4111-8111-111111111111';
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'game',
      profiles: [{ id, selected: true, title: '', width: 1280, height: 720, x: 100, y: 200 }],
    }),
  );
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation((command: string) => {
    if (command === 'instance_status') return Promise.resolve({ pid: null, running: false });
    if (command === 'resize_instance') return Promise.reject('游戏未能稳定保持 1280×720 像素');
    return Promise.resolve(command === 'launch_instance' ? 123 : true);
  });
  const arrange = vi.fn().mockResolvedValue(true);
  const { result } = renderHook(() => useMultiLaunch(arrange));
  act(() => {
    void result.current.start(result.current.saved.profiles[0]);
  });
  await act(async () => {
    await vi.advanceTimersByTimeAsync(1000);
  });
  expect(arrange).toHaveBeenCalledWith(
    expect.arrayContaining([expect.objectContaining({ id, x: 100, y: 200 })]),
  );
  expect(result.current.error).toContain('尺寸');
  expect(result.current.message).toContain('尺寸未确认');
});

it('单窗口执行前发现已运行时保留现状，不重复创建或调整尺寸', async () => {
  /** 恢复的窗口已有尺寸，执行前核对不能清除其初始化记录。 */
  const id = '11111111-1111-4111-8111-111111111111';
  localStorage.setItem(
    'pinganchong-multi-v1',
    JSON.stringify({
      root: 'game',
      profiles: [{ id, selected: true, title: '', width: 1280, height: 720, x: 0, y: 0 }],
    }),
  );
  bridge.invoke.mockReset();
  bridge.invoke.mockImplementation(async (command: string) =>
    command === 'instance_status' ? { pid: 12, running: true, recovered: true } : true,
  );
  const arrange = vi.fn();
  const { result } = renderHook(() => useMultiLaunch(arrange));
  await act(async () => {
    await result.current.start(result.current.saved.profiles[0]);
  });
  expect(result.current.message).toBe('窗口已在运行，无需启动。');
  expect(bridge.invoke).not.toHaveBeenCalledWith('launch_instance', expect.anything());
  expect(bridge.invoke).not.toHaveBeenCalledWith('resize_instance', expect.anything());
  expect(arrange).not.toHaveBeenCalled();
});

/** @file 验证批量创建先于尺寸确认、取消只停止后续进程，以及部分失败后的窗口收尾。 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { launchBatch } from '../src/features/multi-launch/services/batch-launch';
import { batchLaunchContext as context } from './helpers/batch-launch-context';

/** 原生命令替身与真实执行顺序，不访问桌面或游戏。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
/** 启动命令序列不含并行的网络诊断探测，探测另由专项测试验证。 */
function launchCommands(): string[] {
  return bridge.invoke.mock.calls
    .map(([command]) => String(command))
    .filter((command) => command !== 'probe_netease_network');
}

beforeEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => vi.useRealTimers());

it('首窗无需更新时先创建其余进程，再统一确认尺寸、排列并保存耗时', async () => {
  const { options, progress, cancelled } = context();
  const started = new Set<string>();
  bridge.invoke.mockImplementation(async (command: string, args: { id: string }) => {
    if (command === 'launch_instance') {
      started.add(args.id);
      return started.size;
    }
    if (command === 'instance_status') return { pid: null, running: started.has(args.id) };
    if (command === 'wait_instance_window') return args.id !== 'first' || Date.now() >= 500;
    if (command === 'resize_instance') return { client_width: 640, client_height: 360 };
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(0);
  expect(started.size).toBe(3);
  expect(options.onWindowReady).not.toHaveBeenCalled();
  const commands = launchCommands();
  expect(commands.lastIndexOf('launch_instance')).toBeLessThan(
    commands.indexOf('wait_instance_window'),
  );
  await vi.advanceTimersByTimeAsync(1000);
  await completion;
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(bridge.invoke).toHaveBeenCalledWith(
    'resize_instance',
    expect.objectContaining({ starting: true }),
  );
  /** 同一配置同时供进程创建前的预设和创建后的精确复测，不让两套尺寸互相覆盖。 */
  expect(bridge.invoke).toHaveBeenCalledWith(
    'launch_instance',
    expect.objectContaining({ initialSize: { width: 640, height: 360 } }),
  );
  expect(options.initializing.current.size).toBe(0);
  expect(JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]')[0]).toMatchObject(
    { requested: 3, started: 3, ready: 3, failures: 0 },
  );
});

it('取消后不再创建后续进程，但已创建窗口仍完成尺寸和排列', async () => {
  const { options, progress, cancelled } = context();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'launch_instance') {
      cancelled.current = true;
      return 12;
    }
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'resize_instance') return { client_width: 640, client_height: 360 };
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(1000);
  await completion;
  expect(bridge.invoke.mock.calls.filter((call) => call[0] === 'launch_instance')).toHaveLength(1);
  expect(bridge.invoke).toHaveBeenCalledWith(
    'resize_instance',
    expect.objectContaining({ id: 'first' }),
  );
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.setMessage).toHaveBeenCalledWith(expect.stringContaining('已取消'));
  expect(options.initializing.current.size).toBe(0);
});

it('后续进程创建失败仍收尾前面的窗口，保留错误并释放队列状态', async () => {
  const { options, progress, cancelled } = context();
  bridge.invoke.mockImplementation(async (command: string, args: { id: string }) => {
    if (command === 'launch_instance') {
      if (args.id === 'second') throw new Error('启动被拒绝');
      return 12;
    }
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'resize_instance') return { client_width: 640, client_height: 360 };
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(1000);
  await completion;
  expect(bridge.invoke.mock.calls.filter((call) => call[0] === 'launch_instance')).toHaveLength(2);
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.setError).toHaveBeenCalledWith(expect.stringContaining('启动被拒绝'));
  expect(options.setBusy).toHaveBeenLastCalledWith('');
  expect(options.initializing.current.size).toBe(0);
});

it('全部窗口的尺寸校验失败时仍执行最终排列，错误与布局结果分别保留', async () => {
  /** 可见窗口仍可按实测尺寸移动，尺寸失败不能让全部窗口留在默认中心。 */
  const { options, progress, cancelled } = context();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'launch_instance') return 12;
    if (command === 'resize_instance') throw new Error('游戏未能稳定保持 640×360 像素');
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(1000);
  await completion;
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.onWindowReady).toHaveBeenCalledWith(options.saved.profiles);
  expect(progress.update).toHaveBeenCalledWith({ layoutDone: true });
  expect(options.setError).toHaveBeenCalledWith(
    expect.stringContaining('3 个游戏窗口已显示；3 个窗口尺寸未确认'),
  );
  expect(options.setError).not.toHaveBeenCalledWith(expect.stringContaining('启动失败'));
  expect(options.setMessage).toHaveBeenCalledWith(expect.stringContaining('尺寸未确认'));
  expect(options.setMessage).not.toHaveBeenCalledWith(expect.stringContaining('启动队列已完成'));
  expect(options.sized.current).toEqual({ first: 12, second: 12, third: 12 });
  expect(JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]')[0]).toMatchObject(
    { visible: 3, ready: 0, layoutDone: true },
  );
});

it('全部勾选窗口已运行时只更新状态，不等待、不调整尺寸或重新排列', async () => {
  /** 即使绕过已置灰的按钮，执行层仍须再次核对实际进程。 */
  const { options, progress, cancelled } = context();
  bridge.invoke.mockResolvedValue({ pid: 12, running: true });
  await launchBatch(options, progress, cancelled);
  expect(launchCommands()).toEqual(['instance_status', 'instance_status', 'instance_status']);
  expect(options.onWindowReady).not.toHaveBeenCalled();
  expect(options.setMessage).toHaveBeenCalledWith('勾选的窗口均已运行，无需启动。');
  expect(options.sized.current).toEqual({});
});

it('混合状态只启动并调整未运行的窗口，重复调用不会创建第二个队列', async () => {
  /** first、third 已运行；second 是唯一应创建和初始化的实例。 */
  const { options, progress, cancelled } = context();
  bridge.invoke.mockImplementation(async (command: string, args: { id: string }) => {
    if (command === 'instance_status')
      return { pid: args.id === 'second' ? null : 12, running: args.id !== 'second' };
    if (command === 'launch_instance') return 24;
    if (command === 'resize_instance') return { client_width: 640, client_height: 360 };
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(1000);
  await completion;
  expect(
    bridge.invoke.mock.calls
      .filter((call) => call[0] === 'launch_instance')
      .map((call) => call[1].id),
  ).toEqual(['second']);
  expect(
    bridge.invoke.mock.calls
      .filter((call) => call[0] === 'resize_instance')
      .map((call) => call[1].id),
  ).toEqual(['second']);
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.sized.current).toEqual({ second: 24 });
  expect(progress.update).toHaveBeenCalledWith(expect.objectContaining({ total: 1, current: 1 }));
});

it('全部启动期尺寸确认结束后才排列，中途不撤下初始化保护', async () => {
  /** 原生尺寸请求由测试逐一完成，模拟多个游戏加载速度不同。 */
  const { options, progress, cancelled } = context();
  const complete: Array<() => void> = [];
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'launch_instance') return 12;
    if (command === 'resize_instance')
      return new Promise((resolve) =>
        complete.push(() => resolve({ client_width: 640, client_height: 360 })),
      );
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(1000);
  expect(complete).toHaveLength(3);
  complete[0]();
  await vi.advanceTimersByTimeAsync(1000);
  expect(options.onWindowReady).not.toHaveBeenCalled();
  expect(options.initializing.current.size).toBe(3);
  complete.slice(1).forEach((finish) => finish());
  await vi.advanceTimersByTimeAsync(300);
  await completion;
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.initializing.current.size).toBe(0);
});

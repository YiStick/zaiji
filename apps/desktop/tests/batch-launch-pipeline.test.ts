/** @file 用可控时钟验证窗口等待与尺寸确认真正重叠执行，同时保留失败隔离。 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { launchBatch } from '../src/features/multi-launch/services/batch-launch';
import { batchLaunchContext } from './helpers/batch-launch-context';
import { nativeResizeTiming } from './helpers/native-resize-timing';
import * as performanceSettings from '../src/features/multi-launch/services/launch-performance';

/** 原生命令只使用替身，不创建进程或调整桌面。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

beforeEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.spyOn(performance, 'now').mockImplementation(() => Date.now());
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('早出现窗口的尺寸确认与慢窗口加载重叠，三个窗口在三秒内统一完成', async () => {
  /** first 尺寸确认耗时三秒，second 三秒后才出现，两段工作应重叠。 */
  const { options, progress, cancelled } = batchLaunchContext();
  const started = new Set<string>();
  bridge.invoke.mockImplementation(async (command: string, args: { id: string }) => {
    if (command === 'instance_status')
      return { pid: started.has(args.id) ? 12 : null, running: started.has(args.id) };
    if (command === 'launch_instance') {
      started.add(args.id);
      return 12;
    }
    if (command === 'wait_instance_window') return args.id !== 'second' || Date.now() >= 3000;
    if (command === 'resize_instance') {
      if (args.id === 'first')
        await new Promise<void>((resolve) => window.setTimeout(resolve, 3000));
      return { client_width: 640, client_height: 360 };
    }
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(0);
  expect(started.size).toBe(3);
  expect(bridge.invoke).toHaveBeenCalledWith(
    'resize_instance',
    expect.objectContaining({ id: 'first', starting: true }),
  );
  expect(bridge.invoke).not.toHaveBeenCalledWith(
    'resize_instance',
    expect.objectContaining({ id: 'second' }),
  );
  expect(options.onWindowReady).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(3000);
  await completion;
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  /** 重叠阶段单独计时，两个逐窗最大值不能相加成六秒。 */
  const timings: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(timings).toEqual([
    expect.objectContaining({
      totalMs: 3000,
      pipelineMs: 3000,
      waitMs: 3000,
      resizeMs: 3000,
      ready: 3,
      windowTimings: [
        expect.objectContaining({ slot: 1, waitMs: 0, resizeMs: 3000, visible: true, ready: true }),
        expect.objectContaining({ slot: 2, waitMs: 3000, resizeMs: 0, visible: true, ready: true }),
        expect.objectContaining({ slot: 3, waitMs: 0, resizeMs: 0, visible: true, ready: true }),
      ],
    }),
  ]);
});

it('等待失败与尺寸失败独立保留，其余窗口继续完成后统一排列', async () => {
  /** second 加载时退出，third 拒绝尺寸；first 仍正常就绪并参与最终排列。 */
  const { options, progress, cancelled } = batchLaunchContext();
  const started = new Set<string>();
  bridge.invoke.mockImplementation(async (command: string, args: { id: string }) => {
    if (command === 'instance_status')
      return { pid: 12, running: started.has(args.id) && args.id !== 'second' };
    if (command === 'launch_instance') {
      started.add(args.id);
      return 12;
    }
    if (command === 'wait_instance_window') {
      if (args.id === 'second') throw new Error('游戏进程已退出。');
      return true;
    }
    if (command === 'resize_instance') {
      if (args.id === 'third') throw new Error('尺寸不接受');
      return { client_width: 640, client_height: 360 };
    }
    return true;
  });
  await launchBatch(options, progress, cancelled);
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.setError).toHaveBeenCalledWith(
    expect.stringMatching(/游戏进程已退出.*尺寸不接受/),
  );
  expect(options.sized.current).toEqual({ first: 12, third: 12 });
  expect(options.initializing.current.size).toBe(0);
  /** 只验证可公开的计时和结果字段，不依赖未校验的外部结构访问。 */
  const timings: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(timings).toEqual([
    expect.objectContaining({ visible: 2, ready: 1, failures: 2, layoutDone: true }),
  ]);
});

it.each([true, false])('原生诊断合法性为%s时均能完成启动，只保留有效计时', async (valid) => {
  /** native 包含额外未知字段，用于确保批量记录只保存校验后的允许字段。 */
  const native = nativeResizeTiming();
  const { options, progress, cancelled } = batchLaunchContext();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { pid: null, running: false };
    if (command === 'launch_instance') return 12;
    if (command === 'resize_instance')
      return {
        client_width: 640,
        client_height: 360,
        native_timing: valid
          ? { ...native, account: 'private-account' }
          : { account: 'private-account' },
      };
    return true;
  });
  await launchBatch(options, progress, cancelled);
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  /** stored、timings 分别检查原始序列化内容与业务完成计数。 */
  const stored = localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]';
  const timings: unknown = JSON.parse(stored);
  expect(stored).not.toContain('private-account');
  expect(stored.includes('operation_ms')).toBe(valid);
  expect(timings).toEqual([expect.objectContaining({ ready: 3, failures: 0 })]);
});

it('尺寸初始化排队不延迟可见里程碑，且真实桥接同时最多执行两个尺寸操作', async () => {
  /** gates 控制尺寸返回；配置限制两个槽位，第三窗必须先记录可见再排队。 */
  vi.spyOn(performanceSettings, 'loadLaunchPerformance').mockReturnValue({
    profile: 'adaptive',
    asynchronous: true,
    concurrency: 2,
    scenario: 'warm',
  });
  const { options, progress, cancelled } = batchLaunchContext();
  const gates: Array<() => void> = [];
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { running: false, pid: null };
    if (command === 'launch_instance') return 12;
    if (command === 'resize_instance') {
      await new Promise<void>((resolve) => gates.push(resolve));
      return { client_width: 640, client_height: 360 };
    }
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(0);
  expect(gates).toHaveLength(2);
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'wait_instance_window'),
  ).toHaveLength(3);
  await vi.advanceTimersByTimeAsync(500);
  gates.splice(0).forEach((release) => release());
  await vi.advanceTimersByTimeAsync(0);
  expect(gates).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(500);
  gates[0]();
  await completion;
  const stored: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(stored).toEqual([
    expect.objectContaining({
      firstVisibleMs: 0,
      allVisibleMs: 0,
      allReadyMs: 1000,
      windowTimings: expect.arrayContaining([
        expect.objectContaining({ slot: 3, queueMs: 500, visibleAtMs: 0 }),
      ]),
    }),
  ]);
});

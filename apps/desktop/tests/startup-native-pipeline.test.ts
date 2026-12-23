/** @file 验证默认原生流水线单次提交、部分失败隔离、进度排序及晚到通知。 */
import { afterEach, expect, it, vi } from 'vitest';
import { launchBatch } from '../src/features/multi-launch/services/batch-launch';
import { initializeWindow } from '../src/features/multi-launch/services/initialize-window';
import { parseStartupResult } from '../src/features/multi-launch/model/startup-task';
import { loadLaunchPerformance } from '../src/features/multi-launch/services/launch-performance';
import { batchLaunchContext } from './helpers/batch-launch-context';
import { startupOutcome } from './helpers/startup-outcome';
import { parseLaunchExperiments } from '../src/features/multi-launch/model/launch-experiments';

/** 模拟真实 Channel 仅传输 unknown；测试须验证进度不会代替最终结果。 */
const bridge = vi.hoisted(() => ({
  invoke: vi.fn(),
  channels: [] as Array<{ onmessage?: (event: unknown) => void }>,
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: bridge.invoke,
  Channel: class {
    constructor() {
      bridge.channels.push(this);
    }
    onmessage?: (event: unknown) => void;
  },
}));
afterEach(() => {
  localStorage.clear();
  bridge.invoke.mockReset();
  bridge.channels.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});

it('默认每窗仅提交一次原生任务，尺寸失败保留可见数并统一排列', async () => {
  const { options, progress, cancelled } = batchLaunchContext();
  options.experiments = parseLaunchExperiments({ nativeCreation: false });
  bridge.invoke.mockImplementation(async (command: string, args: Record<string, unknown>) => {
    if (command === 'instance_status') return { running: false, pid: null };
    if (command === 'launch_instance') return 123;
    if (command === 'initialize_instance') {
      const input = args.input as { id: string };
      if (input.id === 'second') return startupOutcome(640, 360, '尺寸未稳定');
      if (input.id === 'third')
        return {
          ...startupOutcome(),
          visible: false,
          resize: null,
          error: '游戏已退出',
          timing: { ...startupOutcome().timing, visible_ms: null },
        };
      return startupOutcome(640, 360);
    }
    return true;
  });
  await launchBatch(options, progress, cancelled);
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'initialize_instance'),
  ).toHaveLength(3);
  expect(
    bridge.invoke.mock.calls.some(([command]) =>
      ['wait_instance_window', 'resize_instance'].includes(command),
    ),
  ).toBe(false);
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  expect(options.sized.current).toEqual({ first: 123, second: 123 });
  expect(options.initializing.current.size).toBe(0);
  const stored: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(stored).toEqual([
    expect.objectContaining({
      revision: 'startup-confirmation-v8',
      ready: 1,
      visible: 2,
      failures: 2,
      layoutDone: true,
      windowTimings: expect.arrayContaining([
        expect.objectContaining({
          nativeJob: expect.objectContaining({ worker_queue_ms: 1, total_ms: 852 }),
        }),
      ]),
    }),
  ]);
});

it('通道可见通知先于结果，非法或晚到通知不改变任务归属', async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  const { options } = batchLaunchContext();
  const observed = vi.fn();
  let finish: ((value: unknown) => void) | undefined;
  bridge.invoke.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const completion = initializeWindow(
    options.saved.profiles[0],
    loadLaunchPerformance(),
    undefined,
    undefined,
    observed,
  );
  const channel = bridge.channels[0];
  channel.onmessage?.({ phase: 'visible', elapsed_ms: NaN });
  expect(observed).not.toHaveBeenCalled();
  channel.onmessage?.({ phase: 'visible', elapsed_ms: 10 });
  expect(observed).toHaveBeenCalledTimes(1);
  finish?.(startupOutcome(640, 360));
  expect((await completion).ready).toBe(true);
  channel.onmessage?.({ phase: 'visible', elapsed_ms: 9999 });
  expect(observed).toHaveBeenCalledTimes(1);
});

it('未知协议、尺寸偏差和互相矛盾的里程碑不能被当作成功', () => {
  expect(() => parseStartupResult(true, 1280, 720)).toThrow();
  expect(() => parseStartupResult(startupOutcome(1278, 720), 1280, 720)).toThrow();
  expect(() => parseStartupResult({ ...startupOutcome(), visible: false }, 1280, 720)).toThrow();
  expect(() =>
    parseStartupResult(
      { ...startupOutcome(), timing: { ...startupOutcome().timing, total_ms: 1 } },
      1280,
      720,
    ),
  ).toThrow();
  expect(parseStartupResult(startupOutcome(1280, 720, '尺寸失败'), 1280, 720)).toMatchObject({
    visible: true,
    ready: false,
  });
});

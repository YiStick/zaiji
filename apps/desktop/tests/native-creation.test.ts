/** @file 验证单次原生创建、部分成功、取消和晚到通道消息，不启动真实游戏。 */
import { afterEach, expect, it, vi } from 'vitest';
import { launchBatch } from '../src/features/multi-launch/services/batch-launch';
import { createNativeBatchProcesses } from '../src/features/multi-launch/services/batch-native-creation';
import { parseNativeCreation } from '../src/features/multi-launch/model/native-creation';
import { startupPreset } from '../src/features/multi-launch/model/startup-presets';
import { benchmarkExperiments } from '../src/features/multi-launch/model/benchmark-experiments';
import { loadLaunchPerformance } from '../src/features/multi-launch/services/launch-performance';
import { batchLaunchContext } from './helpers/batch-launch-context';
import { startupOutcome } from './helpers/startup-outcome';
import { parseLaunchExperiments } from '../src/features/multi-launch/model/launch-experiments';

/** 所有跨进程操作由测试承接，通道仍只发送未知数据。 */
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
  vi.useRealTimers();
  bridge.invoke.mockReset();
  bridge.channels.length = 0;
  Reflect.deleteProperty(window, '__TAURI_INTERNALS__');
});
/** 生成已登记前缀，取消或失败必须显式标记未返回项。@param count 前缀数。@returns 测试协议。 */
function report(count = 3) {
  return {
    entries: Array.from({ length: count }, (_, index) => ({
      slot: index + 1,
      pid: 101 + index,
      created: true,
    })),
    failure: null,
    cancelled: false,
    worker_queue_ms: 1,
    operation_ms: 20,
  };
}
it('一次创建保留运行项和部分失败，已新建窗口继续确认和排列，历史不含PID', async () => {
  const { options, progress, cancelled } = batchLaunchContext();
  options.experiments = parseLaunchExperiments(null);
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'begin_launch_batch') return true;
    if (command === 'create_batch_instances')
      return {
        ...report(2),
        entries: [
          { slot: 1, pid: 101, created: true },
          { slot: 2, pid: 102, created: false },
        ],
        failure: { slot: 3, error: '创建失败' },
      };
    if (command === 'initialize_instance') return startupOutcome(640, 360);
    return true;
  });
  await launchBatch(options, progress, cancelled);
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'create_batch_instances'),
  ).toHaveLength(1);
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'initialize_instance'),
  ).toHaveLength(1);
  expect(
    bridge.invoke.mock.calls.some(([command]) =>
      ['instance_status', 'launch_instance'].includes(String(command)),
    ),
  ).toBe(false);
  expect(options.onWindowReady).toHaveBeenCalledOnce();
  expect(progress.update).toHaveBeenCalledWith(
    expect.objectContaining({
      total: 1,
      requested: 3,
      creationFailure: expect.stringContaining('创建失败'),
    }),
  );
  expect(options.initializing.current.size).toBe(0);
  expect(options.sized.current).toEqual({ first: 101 });
  const saved: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(saved).toEqual([
    expect.objectContaining({
      revision: 'startup-confirmation-v8',
      started: 1,
      ready: 1,
      failures: 1,
      creationNative: expect.objectContaining({ operation_ms: 20 }),
    }),
  ]);
  expect(JSON.stringify(saved)).not.toMatch(/"pid"|"accountId"|"root"/);
});
it('通道只更新进度，未知或晚到消息不能创建状态或污染下一轮', async () => {
  Object.defineProperty(window, '__TAURI_INTERNALS__', { value: {}, configurable: true });
  const { options, progress, cancelled } = batchLaunchContext();
  let finish: ((value: unknown) => void) | undefined;
  bridge.invoke.mockImplementation((command: string) =>
    command === 'create_batch_instances'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(true),
  );
  const pending = createNativeBatchProcesses(
    options,
    options.saved.profiles,
    progress,
    'token',
    () => cancelled.current,
    loadLaunchPerformance(),
    startupPreset('default'),
  );
  await vi.waitFor(() => expect(bridge.channels).toHaveLength(1));
  const channel = bridge.channels[0];
  channel.onmessage?.({ slot: 1, created: 1 });
  expect(options.sized.current).toEqual({});
  const before = progress.update.mock.calls.length;
  channel.onmessage?.({ slot: '2', created: 2 });
  channel.onmessage?.({ slot: 1, created: 0 });
  expect(progress.update.mock.calls).toHaveLength(before);
  finish?.(report());
  expect((await pending).entries).toHaveLength(3);
  const after = progress.update.mock.calls.length;
  channel.onmessage?.({ slot: 3, created: 3 });
  expect(progress.update.mock.calls).toHaveLength(after);
});
it('取消只停止后续创建并保留已登记前缀，结束后清理轮询', async () => {
  vi.useFakeTimers();
  const { options, progress, cancelled } = batchLaunchContext();
  let finish: ((value: unknown) => void) | undefined;
  bridge.invoke.mockImplementation((command: string) =>
    command === 'create_batch_instances'
      ? new Promise((resolve) => {
          finish = resolve;
        })
      : Promise.resolve(true),
  );
  const pending = createNativeBatchProcesses(
    options,
    options.saved.profiles,
    progress,
    'token',
    () => cancelled.current,
    loadLaunchPerformance(),
    startupPreset('default'),
  );
  await vi.advanceTimersByTimeAsync(0);
  cancelled.current = true;
  await vi.advanceTimersByTimeAsync(50);
  expect(bridge.invoke).toHaveBeenCalledWith('cancel_batch_creation', { token: 'token' });
  finish?.({ ...report(1), cancelled: true });
  expect((await pending).entries).toHaveLength(1);
  expect(vi.getTimerCount()).toBe(0);
  expect(bridge.invoke.mock.calls.some(([command]) => String(command).includes('close'))).toBe(
    false,
  );
});
it('布尔、伪造下标、缺失前缀与未标记停止的部分结果均不能宣告创建完成', () => {
  for (const value of [
    true,
    null,
    {},
    { ...report(1) },
    { ...report(), entries: [{ slot: 2, pid: 101, created: true }] },
    { ...report(), entries: [{ slot: 1, pid: 0, created: true }] },
  ])
    expect(() => parseNativeCreation(value, 3)).toThrow();
  expect(parseNativeCreation({ ...report(1), cancelled: true }, 3).entries).toHaveLength(1);
});
it('原生失败不盲目重放旧启动协议，避免重复创建游戏', async () => {
  const { options, progress } = batchLaunchContext();
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'create_batch_instances') throw new Error('原生创建失败');
    return true;
  });
  const result = await createNativeBatchProcesses(
    options,
    options.saved.profiles,
    progress,
    'token',
    () => false,
    loadLaunchPerformance(),
    startupPreset('default'),
  );
  expect(result.failures).toEqual(['Error: 原生创建失败']);
  expect(result.needsCleanup).toBe(true);
  expect(bridge.invoke).not.toHaveBeenCalledWith('launch_instance', expect.anything());
});
it('对照只改变创建入口，新旧修订按真实机制分组', () => {
  const standard = startupPreset('default');
  expect(startupPreset('legacy-creation')).toEqual({ ...standard, nativeCreation: false });
  expect(benchmarkExperiments('startup-overlapped-placement-v6', {})).toMatchObject({
    nativeCreation: false,
  });
  expect(benchmarkExperiments('startup-native-creation-v7', {})).toEqual(standard);
});

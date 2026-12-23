/** @file 验证实验参数边界、真实错峰成本及取消语义，不创建真实游戏进程。 */
import { afterEach, expect, it, vi } from 'vitest';
import { parseLaunchExperiments } from '../src/features/multi-launch/model/launch-experiments';
import { launchBatch } from '../src/features/multi-launch/services/batch-launch';
import { batchLaunchContext } from './helpers/batch-launch-context';
import { startupOutcome } from './helpers/startup-outcome';

/** 只替换跨进程桥接，保持实际创建节奏和总计时逻辑。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
  bridge.invoke.mockReset();
});

it('默认启用平稳流畅多开策略，越界参数整份回退且丢弃未知字段', () => {
  const defaults = parseLaunchExperiments(null);
  expect(defaults).toMatchObject({
    nativePipeline: true,
    groupSize: 2,
    staggerMs: 450,
    prefetchMiB: 0,
    priority: 'below-normal',
  });
  for (const priority of ['below-normal', 'normal', 'above-normal'] as const) {
    expect(parseLaunchExperiments({ priority })).toEqual({ ...defaults, priority });
  }
  for (const invalid of [
    { groupSize: 0 },
    { groupSize: 51 },
    { staggerMs: 1001 },
    { prefetchMiB: 65 },
    { priority: 'realtime' },
    { overlapPlacement: 1 },
    { discoveryIntervalMs: 0 },
    { discoveryIntervalMs: 50 },
    { discoveryIntervalMs: 501 },
    { nativePipeline: 'true' },
  ])
    expect(parseLaunchExperiments(invalid)).toEqual(defaults);
  expect(parseLaunchExperiments({ prefetchMiB: 16, privateAccount: 'secret' })).toEqual({
    ...defaults,
    prefetchMiB: 16,
  });
});

it.each([false, true])('组间等待计入总耗时，等待时取消=%s不再创建后续进程', async (cancel) => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  vi.spyOn(performance, 'now').mockImplementation(() => Date.now());
  const { options, progress, cancelled } = batchLaunchContext();
  options.experiments = parseLaunchExperiments({
    nativeCreation: false,
    groupSize: 2,
    staggerMs: 100,
    prefetchMiB: 16,
    priority: 'above-normal',
  });
  bridge.invoke.mockImplementation(async (command: string) => {
    if (command === 'instance_status') return { running: false, pid: null };
    if (command === 'launch_instance') return 123;
    if (command === 'initialize_instance') return startupOutcome(640, 360);
    if (command === 'launch_batch_diagnostics')
      return { budget_bytes: 16 * 1024 * 1024, read_bytes: 1024, file_count: 1, elapsed_ms: 3 };
    return true;
  });
  const completion = launchBatch(options, progress, cancelled);
  await vi.advanceTimersByTimeAsync(0);
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'launch_instance'),
  ).toHaveLength(2);
  if (cancel) cancelled.current = true;
  await vi.advanceTimersByTimeAsync(100);
  await completion;
  expect(
    bridge.invoke.mock.calls.filter(([command]) => command === 'launch_instance'),
  ).toHaveLength(cancel ? 2 : 3);
  expect(bridge.invoke).toHaveBeenCalledWith(
    'launch_instance',
    expect.objectContaining({ priority: 'above-normal' }),
  );
  expect(options.onWindowReady).toHaveBeenCalledTimes(1);
  const stored: unknown = JSON.parse(localStorage.getItem('pinganchong-launch-timing-v1') ?? '[]');
  expect(stored).toEqual([
    expect.objectContaining({
      createMs: 100,
      totalMs: 100,
      cancelled: cancel,
      preparation: expect.objectContaining({ read_bytes: 1024 }),
      experiments: expect.objectContaining({ groupSize: 2, staggerMs: 100 }),
    }),
  ]);
});

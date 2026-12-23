// @vitest-environment jsdom
/** @file 验证默认平稳流畅多开策略（每组 2 窗、组间 450ms、低于正常优先级）及完整 IPC 透传。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLaunchExperiments } from '../src/features/multi-launch/model/launch-experiments';
import { createBatchProcesses } from '../src/features/multi-launch/services/batch-create-processes';
import { loadLaunchExperiments } from '../src/features/multi-launch/services/launch-experiments';
import { loadLaunchPerformance } from '../src/features/multi-launch/services/launch-performance';
import { batchLaunchContext } from './helpers/batch-launch-context';

/** 隔离跨进程桥接，检查默认策略字段是否完整透传至原生批量创建命令。 */
const bridge = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: bridge.invoke }));

afterEach(() => {
  bridge.invoke.mockReset();
});

describe('平稳流畅多开默认策略与 IPC 透传', () => {
  it('默认策略返回每组 2 窗、组间 450ms 错峰与 below-normal 优先级，并校验合法边界', () => {
    const loaded = loadLaunchExperiments();
    expect(loaded).toMatchObject({
      nativeCreation: true,
      groupSize: 2,
      staggerMs: 450,
      priority: 'below-normal',
    });
    expect(parseLaunchExperiments({ priority: 'below-normal' }).priority).toBe('below-normal');
    expect(parseLaunchExperiments({ priority: 'normal' }).priority).toBe('normal');
    expect(parseLaunchExperiments({ priority: 'above-normal' }).priority).toBe('above-normal');
    expect(parseLaunchExperiments({ priority: 'idle' })).toEqual(loaded);
  });

  it('createBatchProcesses 默认将 groupSize=2、staggerMs=450、priority=below-normal 透传至 create_batch_instances', async () => {
    const { options, progress } = batchLaunchContext();
    bridge.invoke.mockImplementation(async (command: string) => {
      if (command === 'begin_launch_batch') return true;
      if (command === 'create_batch_instances') {
        return {
          entries: options.saved.profiles.map((_, index) => ({
            slot: index + 1,
            pid: 500 + index,
            created: true,
          })),
          failure: null,
          cancelled: false,
          worker_queue_ms: 0.5,
          operation_ms: 18,
        };
      }
      return true;
    });

    const result = await createBatchProcesses(
      options,
      options.saved.profiles,
      progress,
      'smooth-batch-token',
      () => false,
      loadLaunchPerformance(),
    );

    expect(result.failures).toEqual([]);
    expect(result.entries).toHaveLength(3);
    expect(bridge.invoke).toHaveBeenCalledWith(
      'create_batch_instances',
      expect.objectContaining({
        input: expect.objectContaining({
          token: 'smooth-batch-token',
          groupSize: 2,
          staggerMs: 450,
          priority: 'below-normal',
        }),
      }),
    );
  });
});

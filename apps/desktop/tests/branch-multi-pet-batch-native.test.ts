/** @file 覆盖原生批量创建服务中的取消、预读诊断、通道阶段与缺失索引回退分支。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();

vi.mock('@tauri-apps/api/core', () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
  Channel: class MockChannel {
    onmessage?: (value: unknown) => void;
  },
}));

import type { LaunchOptions } from '../src/features/multi-launch/hooks/useLaunchActions';
import type { useLaunchProgress } from '../src/features/multi-launch/hooks/useLaunchProgress';
import type { WindowProfile } from '../src/features/multi-launch/model/window-types';
import { createNativeBatchProcesses } from '../src/features/multi-launch/services/batch-native-creation';
import {
  parseLaunchExperiments,
  type LaunchExperiments,
} from '../src/features/multi-launch/services/launch-experiments';
import type { LaunchPerformance } from '../src/features/multi-launch/services/launch-performance';

/** 构造窗口配置测试对象。
 * @param id 窗口标识。
 * @returns 窗口配置。
 */
function makeProfile(id: string): WindowProfile {
  return { id, title: '', width: 800, height: 600, x: 0, y: 0, selected: true };
}

/** 构造启动选项上下文。
 * @param savedProfiles 保存在配置表中的窗口列表。
 * @returns 启动选项。
 */
function makeOptions(savedProfiles: WindowProfile[] = []): LaunchOptions {
  return {
    saved: { root: 'D:\\YYS', profiles: savedProfiles },
    highDpi: false,
    accounts: [],
    initializing: { current: new Set<string>() },
    sized: { current: {} },
    setBusy: vi.fn(),
    setError: vi.fn(),
    setMessage: vi.fn(),
    setStates: vi.fn(),
  };
}

/** 构造进度回调桩对象。
 * @returns 进度控制器桩。
 */
function makeProgress(): ReturnType<typeof useLaunchProgress> {
  return {
    progress: null,
    begin: vi.fn(),
    update: vi.fn(),
    finish: vi.fn(),
  };
}

const perf: LaunchPerformance = {
  profile: 'adaptive',
  asynchronous: true,
  concurrency: 2,
  scenario: 'unclassified',
};
const baseExperiments: LaunchExperiments = {
  ...parseLaunchExperiments(null),
  prefetchMiB: 0,
  earlyPlacement: false,
  nativePipeline: false,
};

beforeEach(() => {
  invokeMock.mockReset();
  vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createNativeBatchProcesses 分支覆盖', () => {
  it('覆盖准备前取消、准备返回非真以及准备后取消提前退出', async () => {
    const selected = [makeProfile('w1')];
    const progress = makeProgress();

    const preCancelled = await createNativeBatchProcesses(
      makeOptions(selected),
      selected,
      progress,
      'tok-1',
      () => true,
      perf,
      baseExperiments,
    );
    expect(preCancelled.needsCleanup).toBe(false);
    expect(invokeMock).not.toHaveBeenCalled();

    invokeMock.mockResolvedValueOnce(false);
    const badPrepare = await createNativeBatchProcesses(
      makeOptions(selected),
      selected,
      progress,
      'tok-2',
      () => false,
      perf,
      baseExperiments,
    );
    expect(badPrepare.needsCleanup).toBe(true);
    expect(badPrepare.failures[0]).toContain('批量启动准备结果无效');

    let cancelFlag = false;
    invokeMock.mockImplementationOnce(async () => {
      cancelFlag = true;
      return true;
    });
    const postCancelled = await createNativeBatchProcesses(
      makeOptions(selected),
      selected,
      progress,
      'tok-3',
      () => cancelFlag,
      perf,
      baseExperiments,
    );
    expect(postCancelled.needsCleanup).toBe(true);
    expect(postCancelled.entries).toEqual([]);
  });

  it('覆盖预读诊断、通道更新阶段、缺失索引回退及非布尔取消结果', async () => {
    const selected = [makeProfile('orphan-1'), makeProfile('orphan-2')];
    const progress = makeProgress();
    let cancelFlag = false;

    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === 'begin_launch_batch') return true;
      if (cmd === 'launch_batch_diagnostics') {
        return { budget_bytes: 1024, read_bytes: 512, file_count: 1, elapsed_ms: 4 };
      }
      if (cmd === 'cancel_batch_creation') return 'not-a-bool';
      if (cmd === 'create_batch_instances') {
        const ch = args?.onEvent as { onmessage?: (v: unknown) => void } | undefined;
        cancelFlag = true;
        ch?.onmessage?.({ slot: 1, created: 1, update: 'updating' });
        return {
          entries: [{ slot: 1, pid: 1001, created: true }],
          failure: { slot: 2, error: '启动超时' },
          cancelled: false,
          worker_queue_ms: 1,
          operation_ms: 20,
        };
      }
      return undefined;
    });

    const result = await createNativeBatchProcesses(
      makeOptions([]),
      selected,
      progress,
      'tok-4',
      () => cancelFlag,
      perf,
      { ...baseExperiments, prefetchMiB: 16 },
    );

    expect(result.preparation?.read_bytes).toBe(512);
    expect(result.entries).toHaveLength(1);
    expect(progress.update).toHaveBeenCalledWith(
      expect.objectContaining({ current: 1, created: 1, stage: expect.any(String) }),
    );
    expect(result.failures.some((msg) => msg.includes('启动超时'))).toBe(true);
    expect(result.failures).toContain('取消请求返回了无效结果。');
  });

  it('覆盖取消接口抛错时的错误收集路径', async () => {
    const selected = [makeProfile('w1')];
    const progress = makeProgress();
    let cancelFlag = false;

    invokeMock.mockImplementation(async (cmd: string, args?: Record<string, unknown>) => {
      if (cmd === 'begin_launch_batch') return true;
      if (cmd === 'cancel_batch_creation') throw new Error('IPC 断开');
      if (cmd === 'create_batch_instances') {
        const ch = args?.onEvent as { onmessage?: (v: unknown) => void } | undefined;
        cancelFlag = true;
        ch?.onmessage?.({ slot: 1, created: 0 });
        return {
          entries: [{ slot: 1, pid: 1002, created: false }],
          failure: null,
          cancelled: true,
          worker_queue_ms: 1,
          operation_ms: 5,
        };
      }
      return undefined;
    });

    const result = await createNativeBatchProcesses(
      makeOptions(selected),
      selected,
      progress,
      'tok-5',
      () => cancelFlag,
      perf,
      baseExperiments,
    );
    expect(result.failures.some((msg) => msg.includes('取消后续创建失败'))).toBe(true);
  });
});

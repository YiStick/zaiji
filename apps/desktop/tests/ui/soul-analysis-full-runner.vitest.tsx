/** @file 覆盖 createFullAnalysisRunner 调度器与 useFullAnalysisRunner Hook 的全部分支。 */
import { act, renderHook, waitFor } from '@testing-library/react';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SoulRecord } from '../../src/shared/types/account-types';
import { useFullAnalysisRunner } from '../../src/features/soul-analysis/hooks/useFullAnalysisRunner';
import type {
  PveAssistOptions,
  PveMatrixOptions,
} from '../../src/features/soul-analysis/model/pve-types';
import type { SpeedSolveModes } from '../../src/features/soul-analysis/model/speed-types';
import { createFullAnalysisRunner } from '../../src/features/soul-analysis/services/analysis-runner';
import { writeFullAnalysisCache } from '../../src/features/soul-analysis/services/full-analysis-cache';
import { executeFullAnalysisPipeline } from '../../src/features/soul-analysis/services/full-analysis-pipeline';
import type {
  FullAnalysisWorkerRequest,
  FullAnalysisWorkerResponse,
} from '../../src/features/soul-analysis/services/full-analysis-types';

/** 创建轻量可控的 Mock Worker。@returns 控制句柄。 */
function createMockWorker<TReq, TRes>() {
  const posted: TReq[] = [];
  const instance = {
    onmessage: null as ((event: MessageEvent<TRes>) => void) | null,
    onerror: null as ((event: Event) => void) | null,
    postMessage: (msg: TReq) => posted.push(msg),
    terminate: vi.fn(),
  };
  return {
    worker: instance as unknown as Worker,
    posted,
    emit: (data: TRes) => instance.onmessage?.({ data } as MessageEvent<TRes>),
    fail: () => instance.onerror?.(new Event('error')),
  };
}

const SAMPLE_SOULS: SoulRecord[] = [1, 2, 3, 4, 5, 6].map((pos) => ({
  uid: `full-run-${pos}`,
  suitId: 300048,
  name: '狂骨',
  strongLevel: 15,
  equipId: 100006 + pos * 10000,
  baseAttrs: pos === 2 ? { speedAdditionVal: 57 } : { attackAdditionRate: 0.55 },
  randomAttrs: { speedAdditionVal: 5, critRateAdditionVal: 0.15, critPowerAdditionVal: 0.2 },
}));

const MATRIX_OPTIONS: PveMatrixOptions = {
  heroId: '361',
  fullCritOnly: false,
  superStar: false,
  minSpeed: null,
  validInnateOnly: false,
  includeExtendedColumns: false,
  maxLevelOnly: true,
  sixStarOnly: true,
  maxBranches: 32,
};

const ASSIST_OPTIONS: PveAssistOptions = {
  maxLevelOnly: true,
  sixStarOnly: true,
  validInnateOnly: false,
  enabledPresetIds: ['yinyang-yin'],
  maxBranches: 32,
};

const SPEED_MODES: SpeedSolveModes = {
  threshold: 'true17',
  hitMode: 'slot4_hit',
  resistMode: 'slot4_res',
  offenseMode: 'pure_speed',
};

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createFullAnalysisRunner 与 useFullAnalysisRunner', () => {
  it('覆盖 Worker 进度完成、取消、报错、onerror、构造回退与 Hook 生命周期', async () => {
    const baseReq = {
      accountKey: '1:6001',
      capturedAt: '2026-11-30T00:00:00Z',
      souls: SAMPLE_SOULS,
      speedModes: SPEED_MODES,
      matrixOptions: MATRIX_OPTIONS,
      assistOptions: ASSIST_OPTIONS,
      onProgress: vi.fn(),
    };
    const snap = executeFullAnalysisPipeline(
      baseReq,
      () => false,
      () => undefined,
    );
    if (!snap) throw new Error('流水线样本生成失败');

    const mock = createMockWorker<FullAnalysisWorkerRequest, FullAnalysisWorkerResponse>();
    const runner = createFullAnalysisRunner(() => mock.worker);

    const pOk = runner.run(baseReq);
    await waitFor(() => expect(mock.posted).toHaveLength(1));
    const j1 = mock.posted[0].jobId;
    mock.emit({
      type: 'progress',
      jobId: j1,
      progress: {
        phase: 'speed',
        completed: 1,
        total: 2,
        percent: 50,
        stageTitle: '一速',
        currentLabel: '一速',
      },
    });
    mock.emit({ type: 'complete', jobId: j1, snapshot: snap });
    expect((await pOk)?.snapshot.accountKey).toBe('1:6001');
    expect((await runner.loadCached('1:6001'))?.accountKey).toBe('1:6001');

    const pCancelled = runner.run(baseReq);
    await waitFor(() => expect(mock.posted).toHaveLength(2));
    mock.emit({ type: 'cancelled', jobId: mock.posted[1].jobId });
    expect(await pCancelled).toBeNull();

    const pErr = runner.run(baseReq);
    await waitFor(() => expect(mock.posted).toHaveLength(3));
    mock.emit({ type: 'error', jobId: mock.posted[2].jobId, message: 'worker-fail' });
    await expect(pErr).rejects.toThrow('worker-fail');

    const pFail = runner.run(baseReq);
    await waitFor(() => expect(mock.posted).toHaveLength(4));
    mock.fail();
    await expect(pFail).rejects.toThrow('执行异常');

    const fb = createFullAnalysisRunner(() => {
      throw new Error('blocked');
    });
    expect((await fb.run(baseReq))?.snapshot.accountKey).toBe('1:6001');

    /** 测试 useFullAnalysisRunner：无御魂、缓存恢复、启动同步求解与取消清理。 */
    await writeFullAnalysisCache(snap);
    const onRestore = vi.fn();
    const onReset = vi.fn();
    vi.stubGlobal('Worker', undefined);
    const { result, rerender, unmount } = renderHook(
      (props: { hasSouls: boolean; accountKey: string }) =>
        useFullAnalysisRunner({
          ...baseReq,
          hasSouls: props.hasSouls,
          accountKey: props.accountKey,
          onRestoreOptions: onRestore,
          onAccountReset: onReset,
        }),
      { initialProps: { hasSouls: false, accountKey: '1:6001' } },
    );
    expect(result.current.cacheChecked).toBe(true);
    act(() => result.current.startAnalysis());
    expect(result.current.busy).toBe(false);

    rerender({ hasSouls: true, accountKey: '1:6001' });
    await waitFor(() => expect(result.current.fromCache).toBe(true));
    expect(onRestore).toHaveBeenCalledTimes(1);

    act(() => result.current.startAnalysis());
    await waitFor(() => expect(result.current.busy).toBe(false));
    expect(result.current.fromCache).toBe(false);

    act(() => result.current.cancelAnalysis());
    expect(result.current.progress).toBeNull();
    unmount();
  });
});

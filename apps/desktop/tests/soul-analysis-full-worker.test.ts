/** @file 覆盖 full-analysis.worker 全板块线程与 search.worker 单人/整队线程消息协议。 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import type {
  PveAssistOptions,
  PveMatrixOptions,
} from '../src/features/soul-analysis/model/pve-types';
import type { SpeedSolveModes } from '../src/features/soul-analysis/model/speed-types';
import type {
  FullAnalysisWorkerRequest,
  FullAnalysisWorkerResponse,
} from '../src/features/soul-analysis/services/full-analysis-types';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';
import type {
  SearchWorkerRequest,
  SearchWorkerResponse,
} from '../src/features/soul-calculator/model/worker-protocol';

/** 构造六件 1~6 号位满级狂骨样本。@returns 六件御魂。 */
function sampleSouls(): SoulRecord[] {
  return [1, 2, 3, 4, 5, 6].map((pos) => ({
    uid: `fw-${pos}`,
    suitId: 300048,
    name: '狂骨',
    strongLevel: 15,
    equipId: 100006 + pos * 10000,
    baseAttrs: pos === 2 ? { speedAdditionVal: 57 } : { attackAdditionRate: 0.55 },
    randomAttrs: { speedAdditionVal: 5.5, critRateAdditionVal: 0.14, critPowerAdditionVal: 0.22 },
  }));
}

/** 安装可拦截 `self.postMessage` 的伪 Worker 全局对象。@returns 派发函数与收到的消息列表。 */
function stubWorkerSelf<TReq, TRes>() {
  const messages: TRes[] = [];
  const fakeSelf = {
    postMessage: (msg: TRes) => {
      messages.push(msg);
    },
    onmessage: null as ((event: MessageEvent<TReq>) => void) | null,
  };
  vi.stubGlobal('self', fakeSelf);
  return {
    messages,
    dispatch(data: TReq) {
      fakeSelf.onmessage?.({ data } as MessageEvent<TReq>);
    },
  };
}

const MATRIX_OPTIONS: PveMatrixOptions = {
  heroId: '361',
  fullCritOnly: false,
  superStar: false,
  minSpeed: null,
  validInnateOnly: false,
  includeExtendedColumns: false,
  maxLevelOnly: true,
  sixStarOnly: true,
  maxBranches: 64,
};

const ASSIST_OPTIONS: PveAssistOptions = {
  maxLevelOnly: true,
  sixStarOnly: true,
  validInnateOnly: false,
  enabledPresetIds: ['yinyang-yin'],
  maxBranches: 64,
};

const SPEED_MODES: SpeedSolveModes = {
  threshold: 'true17',
  hitMode: 'slot4_hit',
  resistMode: 'slot4_res',
  offenseMode: 'pure_speed',
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe('full-analysis.worker 与 search.worker', () => {
  it('full-analysis.worker 覆盖正常完成、取消与异常处理', async () => {
    const host = stubWorkerSelf<FullAnalysisWorkerRequest, FullAnalysisWorkerResponse>();
    await import('../src/features/soul-analysis/workers/full-analysis.worker');
    const baseReq = {
      type: 'run' as const,
      accountKey: '1:9001',
      capturedAt: '2026-11-30T00:00:00Z',
      souls: sampleSouls(),
      speedModes: SPEED_MODES,
      matrixOptions: MATRIX_OPTIONS,
      assistOptions: ASSIST_OPTIONS,
    };

    host.dispatch({ ...baseReq, jobId: 10 });
    expect(host.messages.some((m) => m.type === 'progress')).toBe(true);
    expect(host.messages.at(-1)?.type).toBe('complete');

    host.messages.length = 0;
    host.dispatch({ type: 'cancel', jobId: 11 });
    host.dispatch({ ...baseReq, jobId: 11 });
    expect(host.messages.at(-1)).toEqual({ type: 'cancelled', jobId: 11 });

    host.messages.length = 0;
    host.dispatch({ ...baseReq, jobId: 12, souls: null as unknown as SoulRecord[] });
    expect(host.messages.at(-1)?.type).toBe('error');
  });

  it('search.worker 覆盖单人搜索与整队联合搜索协议', async () => {
    const host = stubWorkerSelf<SearchWorkerRequest, SearchWorkerResponse>();
    await import('../src/features/soul-calculator/workers/search.worker');
    const souls = sampleSouls();
    const options: SearchOptions = {
      base: { ...blankPanel, attack: 3000, speed: 115, crit: 0.1, critDamage: 1.5 },
      extra: { ...emptyBonus },
      metric: 'damage',
      constraints: [],
      sets: [],
      mainAttrs: {},
      maxLevel: true,
      sixStarOnly: true,
      limit: 200,
      resultLimit: 3,
    };

    host.dispatch({ type: 'single-search', souls, options });
    expect(host.messages.at(-1)?.type).toBe('result');

    host.messages.length = 0;
    host.dispatch({
      type: 'team-search',
      souls,
      request: {
        snapshotId: 'snap-1',
        members: [{ id: 'm1', name: '主力输出', options }],
        candidateLimit: 3,
      },
    });
    expect(host.messages.some((m) => m.type === 'team-progress')).toBe(true);
    expect(host.messages.at(-1)?.type).toBe('team-result');
  });
});

/** @file 补齐全板块缓存与满级整理缓存的异常降级、冷读恢复与定时器取消分支。 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pveCacheVersion } from '../../src/features/soul-analysis/model/pve-hero-stats';
import type { PveBatchResult } from '../../src/features/soul-analysis/model/pve-types';
import {
  clearFullAnalysisCache,
  readFullAnalysisCache,
  writeFullAnalysisCache,
} from '../../src/features/soul-analysis/services/full-analysis-cache';
import { fullAnalysisCacheVersion } from '../../src/features/soul-analysis/services/full-analysis-types';
import type { FullSoulAnalysisSnapshot } from '../../src/features/soul-analysis/services/full-analysis-types';
import { defaultRuleDiscardFilters } from '../../src/features/soul-discard/model/rule-preset-filter';
import {
  clearDiscardResultCache,
  flushDiscardResultCache,
  readDiscardResultCache,
  updateDiscardResultCacheState,
  writeDiscardResultCache,
} from '../../src/features/soul-discard/services/discard-result-cache';
import type { DiscardResultCacheEntry } from '../../src/features/soul-discard/services/discard-result-cache';

/** 构造必定触发 onerror 或 onblocked 的伪 IndexedDB，覆盖缓存异常降级路径。@param mode 失败事件类型。@returns 伪工厂。 */
function failingIndexedDb(mode: 'error' | 'blocked'): IDBFactory {
  return {
    open: () => {
      const req = {
        error: new Error('idb-failed'),
        onupgradeneeded: null as (() => void) | null,
        onsuccess: null as (() => void) | null,
        onerror: null as (() => void) | null,
        onblocked: null as (() => void) | null,
      };
      queueMicrotask(() => {
        if (mode === 'blocked') req.onblocked?.();
        else req.onerror?.();
      });
      return req as unknown as IDBOpenDBRequest;
    },
  } as unknown as IDBFactory;
}

/** 构造合法 PVE 结果。@returns 最小 PVE 结果。 */
function makePve(): PveBatchResult {
  return {
    version: pveCacheVersion,
    computedAt: Date.now(),
    matrix: null,
    assists: [],
    totalElapsedMs: 1,
  };
}

/** 构造合法全板块快照。@param accountKey 账号键。@returns 全板块快照。 */
function makeFullSnap(accountKey: string): FullSoulAnalysisSnapshot {
  return {
    version: fullAnalysisCacheVersion,
    accountKey,
    capturedAt: '2026-11-30T00:00:00Z',
    optionsSignature: 'sig',
    computedAt: Date.now(),
    totalElapsedMs: 1,
    speedModes: {
      threshold: 'true17',
      hitMode: 'slot4_hit',
      resistMode: 'slot4_res',
      offenseMode: 'pure_speed',
    },
    matrixOptions: {
      heroId: '361',
      fullCritOnly: false,
      superStar: false,
      minSpeed: null,
      validInnateOnly: false,
      includeExtendedColumns: false,
      maxLevelOnly: true,
      sixStarOnly: true,
    },
    assistOptions: { maxLevelOnly: true, sixStarOnly: true, validInnateOnly: false },
    dataHealth: { hasNotices: false } as unknown as FullSoulAnalysisSnapshot['dataHealth'],
    speedReport: {} as FullSoulAnalysisSnapshot['speedReport'],
    pveResult: makePve(),
    radarReport: {} as FullSoulAnalysisSnapshot['radarReport'],
    globalUpgradeBuckets: { speed: [], pve: [], multiValid: [] },
    globalUpgradeItems: [],
  };
}

/** 构造满级整理缓存条目。@param accountKey 账号键。@returns 缓存条目。 */
function makeDiscardEntry(accountKey: string): DiscardResultCacheEntry {
  return {
    version: 1,
    accountKey,
    capturedAt: '2026-11-30T00:00:00Z',
    snapshotSignature: 'sig',
    presetId: 'p1',
    presetName: '规则',
    presetSignature: 'ps',
    analyzedAt: Date.now(),
    rows: [],
    summary: {} as DiscardResultCacheEntry['summary'],
    manualKeptIds: [],
    selectedIds: [],
    filters: { ...defaultRuleDiscardFilters },
  };
}

beforeEach(() => {
  localStorage.clear();
  clearDiscardResultCache();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('两大缓存异常降级、冷读恢复与防抖清理冲刺覆盖', () => {
  it('full-analysis-cache 覆盖 IndexedDB 打开报错与阻塞时的内存回退', async () => {
    vi.stubGlobal('indexedDB', failingIndexedDb('error'));
    expect(await writeFullAnalysisCache(makeFullSnap('err-a'))).toBe(false);
    expect((await readFullAnalysisCache('err-a'))?.accountKey).toBe('err-a');
    await clearFullAnalysisCache('err-a');

    vi.stubGlobal('indexedDB', failingIndexedDb('blocked'));
    expect(await writeFullAnalysisCache(makeFullSnap('err-f'))).toBe(false);
    expect((await readFullAnalysisCache('err-f'))?.accountKey).toBe('err-f');
    await clearFullAnalysisCache('err-f');
  });

  it('discard-result-cache 覆盖冷读恢复、非法存储值跳过与防抖定时器的全量/单账号取消', () => {
    vi.useFakeTimers();
    const entry = makeDiscardEntry('cold-1');
    localStorage.setItem('zaiji-soul-discard-cache-v1', JSON.stringify([]));
    expect(readDiscardResultCache('cold-1')).toBeNull();

    localStorage.setItem(
      'zaiji-soul-discard-cache-v1',
      JSON.stringify({ 'cold-1': entry, bad: { version: 99 } }),
    );
    expect(readDiscardResultCache('cold-1')?.accountKey).toBe('cold-1');

    /** 触发防抖定时器后分别用单账号清理与全量清理覆盖定时器取消分支。 */
    writeDiscardResultCache(makeDiscardEntry('t-1'));
    updateDiscardResultCacheState('t-1', {
      manualKeptIds: ['m1'],
      selectedIds: [],
      filters: defaultRuleDiscardFilters,
    });
    clearDiscardResultCache('t-1');

    writeDiscardResultCache(makeDiscardEntry('t-2'));
    updateDiscardResultCacheState('t-2', {
      manualKeptIds: ['m2'],
      selectedIds: [],
      filters: defaultRuleDiscardFilters,
    });
    clearDiscardResultCache();
    flushDiscardResultCache();
    expect(readDiscardResultCache('t-2')).toBeNull();
  });
});

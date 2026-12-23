/** @file 覆盖全板块分析缓存的 IndexedDB 写入淘汰、清理及缺库内存降级分支。 */
import { IDBFactory } from 'fake-indexeddb';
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

/** 构造合法的 PVE 批量缓存对象。@param version 可选版本号覆盖。@returns 最小 PVE 结果。 */
function makePveResult(version = pveCacheVersion): PveBatchResult {
  return { version, computedAt: Date.now(), matrix: null, assists: [], totalElapsedMs: 1 };
}

/** 构造合法的全板块分析缓存快照。@param accountKey 角色标识。@param computedAt 时间戳。@returns 最小全板块快照。 */
function makeFullSnap(accountKey: string, computedAt = Date.now()): FullSoulAnalysisSnapshot {
  return {
    version: fullAnalysisCacheVersion,
    accountKey,
    capturedAt: '2026-11-30T00:00:00Z',
    optionsSignature: 'sig',
    computedAt,
    totalElapsedMs: 2,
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
    dataHealth: {
      totalSixStar: 0,
      matureCount: 0,
      embryoCount: 0,
      assistExcludedCount: 0,
      missingRollCount: 0,
      missingInnateCount: 0,
      hasNotices: false,
    } as unknown as FullSoulAnalysisSnapshot['dataHealth'],
    speedReport: {} as FullSoulAnalysisSnapshot['speedReport'],
    pveResult: makePveResult(),
    radarReport: {} as FullSoulAnalysisSnapshot['radarReport'],
    globalUpgradeBuckets: { speed: [], pve: [], multiValid: [] },
    globalUpgradeItems: [],
  };
}

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('full-analysis-cache', () => {
  it('full-analysis-cache 覆盖 LRU 淘汰、账号清理、缺库降级与无效键拦截', async () => {
    expect(await readFullAnalysisCache('')).toBeNull();
    expect(await readFullAnalysisCache('none')).toBeNull();
    for (let i = 0; i < 32; i++) {
      expect(await writeFullAnalysisCache(makeFullSnap(`fa-${i}`, 1000 + i))).toBe(true);
    }
    expect((await readFullAnalysisCache('fa-31'))?.accountKey).toBe('fa-31');
    await clearFullAnalysisCache('fa-31');
    expect(await readFullAnalysisCache('fa-31')).toBeNull();
    await clearFullAnalysisCache();

    vi.stubGlobal('indexedDB', undefined);
    for (let i = 0; i < 8; i++) {
      expect(await writeFullAnalysisCache(makeFullSnap(`mem-fa-${i}`, i))).toBe(false);
    }
    expect(await readFullAnalysisCache('mem-fa-0')).toBeNull();
    expect((await readFullAnalysisCache('mem-fa-7'))?.accountKey).toBe('mem-fa-7');
    await clearFullAnalysisCache();
  });
});

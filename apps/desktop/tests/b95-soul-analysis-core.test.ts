/** @file 覆盖御魂分析全板块缓存 IndexedDB 异常/淘汰、多有效规则、强化解析与跨板块聚合边界。 */
import { describe, expect, it, vi } from 'vitest';
import { extractRadarPveCache } from '../src/features/soul-analysis/model/analysis-aggregation';
import type { PveMatrixResult } from '../src/features/soul-analysis/model/pve-types';
import { parseSoulRollInfo } from '../src/features/soul-analysis/model/soul-roll-parser';
import { deriveEmbryoAttrConstraints } from '../src/features/soul-analysis/model/upgrade-attr-rules';
import {
  MULTI_VALID_ARCHETYPES,
  multiValidSuitBonus,
} from '../src/features/soul-analysis/model/upgrade-multi-valid-rules';
import {
  clearFullAnalysisCache,
  readFullAnalysisCache,
  writeFullAnalysisCache,
} from '../src/features/soul-analysis/services/full-analysis-cache';
import { fullAnalysisCacheVersion } from '../src/features/soul-analysis/services/full-analysis-types';
import type { FullSoulAnalysisSnapshot } from '../src/features/soul-analysis/services/full-analysis-types';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造通过结构校验的全板块缓存快照。 */
function fakeFullSnapshot(accountKey: string): FullSoulAnalysisSnapshot {
  return {
    version: fullAnalysisCacheVersion,
    accountKey,
    computedAt: Date.now(),
    optionsSignature: 'opt',
    speedReport: {},
    pveResult: {},
    radarReport: {},
    globalUpgradeBuckets: { speed: [], pve: [], multiValid: [] },
    globalUpgradeItems: [],
  } as unknown as FullSoulAnalysisSnapshot;
}

describe('soul-analysis 缓存、多有效规则、强化解析与聚合边界', () => {
  it('full-analysis-cache 覆盖内存 LRU 淘汰及 IndexedDB 读写清 onabort / onerror 全部回调', async () => {
    for (let i = 0; i < 7; i++) {
      await writeFullAnalysisCache(fakeFullSnapshot(`mem-${i}`));
    }
    expect(await readFullAnalysisCache('mem-0')).toBeNull();
    expect(await readFullAnalysisCache('mem-6')).not.toBeNull();

    const origIdb = globalThis.indexedDB;
    const makeTx = () => {
      const tx: Record<string, unknown> = {
        error: new Error('tx-aborted'),
        objectStore: () => ({
          get: () => ({ result: null, error: null }),
          put: () => {},
          delete: () => {},
          clear: () => {},
          index: () => ({ getAllKeys: () => ({}) }),
        }),
      };
      queueMicrotask(() => {
        if (typeof tx.onerror === 'function') (tx.onerror as () => void)();
        if (typeof tx.onabort === 'function') (tx.onabort as () => void)();
      });
      return tx;
    };
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: Record<string, unknown> = {
          result: { transaction: makeTx, close: () => {} },
        };
        queueMicrotask(() => {
          if (typeof req.onsuccess === 'function') (req.onsuccess as () => void)();
        });
        return req;
      },
    });
    try {
      expect(await writeFullAnalysisCache(fakeFullSnapshot('abort-acc'))).toBe(false);
      expect((await readFullAnalysisCache('abort-acc'))?.accountKey).toBe('abort-acc');
      await clearFullAnalysisCache('abort-acc');
      expect(await readFullAnalysisCache('abort-acc')).toBeNull();
      await clearFullAnalysisCache();
    } finally {
      vi.stubGlobal('indexedDB', origIdb);
    }
  });

  it('upgrade-multi-valid-rules、upgrade-attr-rules、soul-roll-parser 与 analysis-aggregation 边界', () => {
    const [atk, hit, res, def, hp] = MULTI_VALID_ARCHETYPES;
    expect(atk.buildLabel(new Set(['speedAdditionVal']))).toBe('攻暴爆速');
    expect(atk.buildLabel(new Set())).toBe('攻暴爆');
    expect(hit.buildLabel(new Set(['maxHpAdditionRate', 'defenseAdditionRate']))).toBe('速命生防');
    expect(hit.buildLabel(new Set(['maxHpAdditionRate']))).toBe('速命生');
    expect(hit.buildLabel(new Set(['defenseAdditionRate']))).toBe('速命防');
    expect(res.buildLabel(new Set(['maxHpAdditionRate', 'defenseAdditionRate']))).toBe('速抗生防');
    expect(res.buildLabel(new Set(['maxHpAdditionRate']))).toBe('速抗生');
    expect(res.buildLabel(new Set(['defenseAdditionRate']))).toBe('速抗防');
    expect(def.buildLabel(new Set(['speedAdditionVal']))).toBe('防暴爆速');
    expect(def.buildLabel(new Set())).toBe('防暴爆');
    expect(hp.buildLabel(new Set(['speedAdditionVal']))).toBe('生暴爆速');
    expect(hp.buildLabel(new Set())).toBe('生暴爆');
    expect(multiValidSuitBonus('999999')).toBe(0);

    expect(
      deriveEmbryoAttrConstraints(['critRateAdditionVal', 'critPowerAdditionVal'])
        .allowedMainAttrsBySlot[6],
    ).toContain('critPowerAdditionVal');
    expect(
      deriveEmbryoAttrConstraints([
        'critRateAdditionVal',
        'critPowerAdditionVal',
        'speedAdditionVal',
      ]).allowedMainAttrsBySlot[2],
    ).toContain('speedAdditionVal');

    expect(parseSoulRollInfo({ strongLevel: 20 } as SoulRecord)).toBeNull();
    expect(
      parseSoulRollInfo({
        strongLevel: 0,
        randomAttrs: { speedAdditionVal: 3 },
        randomAttrRolls: [
          ['speedAdditionVal', 3],
          ['critRateAdditionVal', 0.03],
        ],
      } as unknown as SoulRecord),
    ).toBeNull();
    expect(
      parseSoulRollInfo({
        strongLevel: 3,
        randomAttrs: { speedAdditionVal: 3, critRateAdditionVal: 0.03 },
        randomAttrRolls: [
          ['speedAdditionVal', -1],
          ['critRateAdditionVal', 0.03],
          ['speedAdditionVal', 3],
        ],
      } as unknown as SoulRecord),
    ).toBeNull();

    expect(extractRadarPveCache(null)).toBeUndefined();
    expect(
      extractRadarPveCache({
        metric: 'speed',
        rows: [{ suitId: '300030', cells: [] }],
      } as unknown as PveMatrixResult),
    ).toBeUndefined();
    const defCache = extractRadarPveCache({
      metric: 'defenseCritDamage',
      rows: [
        {
          suitId: '300030',
          cells: [{ result: { value: 1200, pieces: Array(6).fill({ uid: '1' }) } }],
        },
      ],
    } as unknown as PveMatrixResult);
    expect(defCache?.bySuitId['300030']?.defCdmg).toBe(1200);
  });
});

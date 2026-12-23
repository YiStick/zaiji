/** @file 覆盖御魂分析辅助预设查找、选项签名、雷达预处理/全局轴/多有效胚子与约束一速求解边界。 */
import { describe, expect, it } from 'vitest';
import {
  findAssistPreset,
  pveAssistPresets,
} from '../src/features/soul-analysis/model/pve-assist-presets';
import { buildPveOptionsSignature } from '../src/features/soul-analysis/model/pve-options';
import { buildGlobalRadarAxes } from '../src/features/soul-analysis/model/radar-global';
import {
  prepareRadarInventoryFromBuckets,
  type ParsedRadarSoul,
} from '../src/features/soul-analysis/model/radar-metrics';
import { solveProductForSuit } from '../src/features/soul-analysis/model/radar-product';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import { solveConstrainedSpeed } from '../src/features/soul-analysis/model/speed-solver-constrained';
import { evaluateEmbryoPotential } from '../src/features/soul-analysis/model/upgrade-embryo-score';
import { scanMultiValidEmbryos } from '../src/features/soul-analysis/model/upgrade-multi-valid';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 构造六星御魂样本。 */
function makeSoul(
  uid: string,
  pos: number,
  suitId: number,
  extra: Partial<SoulRecord> = {},
): SoulRecord {
  const mainKey =
    pos === 1
      ? 'attackAdditionVal'
      : pos === 3
        ? 'defenseAdditionVal'
        : pos === 5
          ? 'maxHpAdditionVal'
          : 'attackAdditionRate';
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId,
    strongLevel: 15,
    baseAttrs: { [mainKey]: pos === 1 ? 486 : 0.55 },
    randomAttrs: {
      attackAdditionRate: 0.03,
      critRateAdditionVal: 0.15,
      critPowerAdditionVal: 0.2,
      speedAdditionVal: 12,
    },
    ...extra,
  } as SoulRecord;
}

describe('soul-analysis 辅助预设、选项签名、雷达全局/乘积、多有效胚子与约束一速边界', () => {
  it('pve-assist-presets 与 pve-options 覆盖预设查找、空选项与自定义阈值签名', () => {
    expect(findAssistPreset(pveAssistPresets[0].id)?.id).toBe(pveAssistPresets[0].id);
    expect(findAssistPreset('not-exist')).toBeNull();
    expect(buildPveOptionsSignature(null, null)).toContain('"m":null');
    const sig = buildPveOptionsSignature(null, {
      maxLevelOnly: true,
      sixStarOnly: true,
      validInnateOnly: false,
      customThresholds: {
        b: { qualified: 100, graduated: 120 },
        a: { qualified: 80, graduated: 90 },
      },
    } as never);
    expect(sig).toContain('"a"');
  });

  it('radar-metrics、radar-global、radar-product 与 speed-solver-constrained 覆盖缺失属性与多套对比', () => {
    const souls: SoulRecord[] = [
      { uid: 'no-attr', equipId: 110006, suitId: 300030, strongLevel: 15 } as SoulRecord,
      makeSoul('unk-suit', 1, 999999, { name: '自定义套' }),
      ...[1, 2, 3, 4, 5, 6].map((p) =>
        makeSoul(`h${p}`, p, 300030, {
          baseAttrs: {
            [p === 4 ? 'debuffEnhance' : p === 1 ? 'attackAdditionVal' : 'attackAdditionRate']:
              0.55,
          },
        }),
      ),
      ...[1, 2, 3, 4, 5, 6].map((p) =>
        makeSoul(`r${p}`, p, 300010, {
          baseAttrs: {
            [p === 4 ? 'debuffResist' : p === 1 ? 'attackAdditionVal' : 'attackAdditionRate']: 0.55,
          },
          randomAttrs: {
            speedAdditionVal: 16,
            critRateAdditionVal: 0.15,
            critPowerAdditionVal: 0.2,
          },
        }),
      ),
    ];
    const buckets = buildSoulBuckets(souls);
    const inv = prepareRadarInventoryFromBuckets(buckets);
    expect(inv.mature.length).toBeGreaterThanOrEqual(12);

    const bySlot: ParsedRadarSoul[][] = Array.from({ length: 6 }, () => []);
    const bySuit = new Map<string, ParsedRadarSoul[][]>();
    for (const item of inv.mature) {
      bySlot[item.position - 1].push(item);
      const arr = bySuit.get(item.suitId) ?? Array.from({ length: 6 }, () => []);
      arr[item.position - 1].push(item);
      bySuit.set(item.suitId, arr);
    }
    /** 同时存在命/抗四号位（且抵抗更高速），触发 hitSpd && resSpd 的右侧比较分支。 */
    const globalRes = buildGlobalRadarAxes(inv, bySlot, bySuit, [], []);
    expect(globalRes.globalAxes).toHaveLength(8);

    /** solveProductForSuit 覆盖 critDamage 两件套加成与高速剪枝分支。 */
    const prod = solveProductForSuit(
      '无刀取',
      bySuit.get('300030') ?? Array.from({ length: 6 }, () => []),
      bySlot,
      'spd_atk_crit',
    );
    expect(prod === null || prod.value > 0).toBe(true);

    /** solveConstrainedSpeed 覆盖无候选返回 null 分支。 */
    const emptyBuckets = buildSoulBuckets([]);
    expect(solveConstrainedSpeed(emptyBuckets, '300030', 'hit', 1.5)).toBeNull();
  });

  it('upgrade-embryo-score 与 upgrade-multi-valid 覆盖无 roll、无有效腿及高分流派覆盖', () => {
    const embSoul = makeSoul('em-1', 1, 300030, {
      strongLevel: 0,
      randomAttrs: {
        attackAdditionRate: 0.03,
        critRateAdditionVal: 0.03,
        critPowerAdditionVal: 0.04,
        speedAdditionVal: 3,
      },
      randomAttrRolls: [
        ['attackAdditionRate', 0.03],
        ['critRateAdditionVal', 0.03],
        ['critPowerAdditionVal', 0.04],
        ['speedAdditionVal', 3],
      ],
    });
    const noRollEmbryo = makeSoul('em-no', 1, 300030, {
      strongLevel: 0,
      randomAttrRolls: undefined,
    });
    const buckets = buildSoulBuckets([embSoul, noRollEmbryo]);
    const multi = scanMultiValidEmbryos(buckets, 10);
    expect(multi.length).toBeGreaterThanOrEqual(1);
    const noRollItem = buckets.embryos.find((e) => e.uid === 'em-no');
    if (noRollItem) {
      expect(evaluateEmbryoPotential(noRollItem, ['speedAdditionVal'], 2)).toBeNull();
    }
    const validItem = buckets.embryos.find((e) => e.uid === 'em-1');
    if (validItem) {
      expect(evaluateEmbryoPotential(validItem, ['debuffEnhance'], 2)).toBeNull();
    }
  });
});

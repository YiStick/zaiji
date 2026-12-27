/** @file PR-04C 纯算法回归测试：验证雷达散件 64 状态精确 0-1 背包 DP 边界与全链路无原型键穿透。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { analyzePveHeirlooms } from '../src/features/soul-analysis/model/pve-heirloom';
import { RADAR_REF_BASE } from '../src/features/soul-analysis/model/radar-config';
import { prepareRadarInventory } from '../src/features/soul-analysis/model/radar-metrics';
import { solveGlobalScatter } from '../src/features/soul-analysis/model/radar-linear';
import { analyzeAccountRadar } from '../src/features/soul-analysis/model/radar-solver';
import { buildSoulBuckets } from '../src/features/soul-analysis/model/soul-buckets';
import { getSoulDropHint } from '../src/features/soul-analysis/model/soul-drop-hints';
import { analyzeSpeedSouls } from '../src/features/soul-analysis/model/speed-solver';
import { diagnoseLoadoutUpgrade } from '../src/features/soul-analysis/model/upgrade-advisor';
import { soulInnateAttrs } from '../src/features/souls/bonuses';
import { soulDisplayIdentity } from '../src/features/souls/soul-identity';
import { suitNameById, suitNameOf } from '../src/shared/catalog/soul-suit-index';

/** 构造六星 +15 测试御魂（标准 equipId: (10 + position) * 10000 + 6）。 */
function makeMaxSoul(
  uid: string,
  suitId: string,
  position: 1 | 2 | 3 | 4 | 5 | 6,
  defenseRate: number,
  extra?: Partial<SoulRecord>,
): SoulRecord {
  return {
    uid,
    suitId,
    equipId: (10 + position) * 10000 + 6,
    strongLevel: 15,
    baseAttrs: { defenseAdditionVal: 100 },
    randomAttrs: { defenseAdditionRate: defenseRate },
    randomAttrRolls: [['defenseAdditionRate', 1]],
    ...extra,
  };
}

/** 将预处理成品按全局槽位与普通套装槽位建桶。 */
function bucketForScatter(souls: readonly SoulRecord[]) {
  const inv = prepareRadarInventory(souls);
  const globalSlots = [[], [], [], [], [], []] as ReturnType<
    typeof prepareRadarInventory
  >['mature'][];
  const bySuit = new Map<string, typeof globalSlots>();
  for (const item of inv.mature) {
    globalSlots[item.position - 1].push(item);
    if (!item.isBoss && item.suitId) {
      const slots = bySuit.get(item.suitId) ?? [[], [], [], [], [], []];
      slots[item.position - 1].push(item);
      bySuit.set(item.suitId, slots);
    }
  }
  return { globalSlots, bySuit };
}

describe('PR-04C 御魂八维雷达散件精确 DP 与全链路目录原型键防护', () => {
  it('M-20: solveGlobalScatter 64 状态 DP 精确覆盖 2+2+2、同套 6 件双倍、首领固有、slot4Main 与缺位返回', () => {
    const souls: SoulRecord[] = [
      makeMaxSoul('a1', '300010', 1, 0.25),
      makeMaxSoul('a2', '300010', 2, 0.25),
      makeMaxSoul('a3', '300010', 3, 0.24),
      makeMaxSoul('a4', '300010', 4, 0.24),
      makeMaxSoul('b3', '300002', 3, 0.14),
      makeMaxSoul('b4', '300002', 4, 0.14),
      makeMaxSoul('c5', '300035', 5, 0.15),
      makeMaxSoul('c6', '300035', 6, 0.15),
    ];
    const { globalSlots, bySuit } = bucketForScatter(souls);
    const solved = solveGlobalScatter(
      globalSlots,
      bySuit,
      (item) => item.defenseRate * 1000,
      'defenseRate',
      1000,
    );
    expect(solved).not.toBeNull();
    expect(solved!.value).toBeCloseTo(1980, 5);
    expect(solved!.pieces.map((p) => p.uid)).toEqual(['a1', 'a2', 'b3', 'b4', 'c5', 'c6']);

    const noBonus = solveGlobalScatter(
      globalSlots,
      bySuit,
      (item) => item.defenseRate * 1000,
      null,
      0,
    );
    expect(noBonus?.value).toBeCloseTo(1280, 5);
    expect(noBonus?.pieces.map((p) => p.uid)).toEqual(['a1', 'a2', 'a3', 'a4', 'c5', 'c6']);

    // 4 号位主属性约束未命中时返回 null；命中指定主命中御魂时精确采用该件
    expect(
      solveGlobalScatter(globalSlots, bySuit, (i) => i.defenseRate, null, 0, 'debuffEnhance'),
    ).toBeNull();
    const withHit4 = bucketForScatter([
      ...souls,
      makeMaxSoul('h4', '300019', 4, 0.05, {
        baseAttrs: { debuffEnhance: 0.55 },
        randomAttrs: { speedAdditionVal: 16, defenseAdditionRate: 0.05 },
      }),
    ]);
    const hitSolved = solveGlobalScatter(
      withHit4.globalSlots,
      withHit4.bySuit,
      (i) => i.speed,
      null,
      0,
      'debuffEnhance',
    );
    expect(hitSolved?.pieces[3].uid).toBe('h4');

    // 缺失任一号位时返回 null
    const incomplete = bucketForScatter(souls.filter((s) => s.uid !== 'c6'));
    expect(
      solveGlobalScatter(incomplete.globalSlots, incomplete.bySuit, (i) => i.defenseRate, null, 0),
    ).toBeNull();

    // 首领御魂（300053=地震鲶，singleAttr=3 即 +16% 固有防御）计入单件分但不触发普通 +30% 两件套
    const bossSix = ([1, 2, 3, 4, 5, 6] as const).map((pos) =>
      makeMaxSoul(`boss${pos}`, '300053', pos, 0.1, { singleAttr: 3 }),
    );
    const bossBuckets = bucketForScatter(bossSix);
    const bossSolved = solveGlobalScatter(
      bossBuckets.globalSlots,
      bossBuckets.bySuit,
      (i) => i.defenseRate * 1000,
      'defenseRate',
      1000,
    );
    expect(bossSolved?.value).toBeCloseTo(6 * (0.1 + 0.16) * 1000, 5);

    // 同套 6 件激活双倍两件套（2 * 30% = +60% 防御）
    const sixSame = ([1, 2, 3, 4, 5, 6] as const).map((pos) =>
      makeMaxSoul(`s${pos}`, '300010', pos, 0.1),
    );
    const defAxis = analyzeAccountRadar(sixSame).globalAxes.find((a) => a.axisId === 'def_hp_spec');
    expect(defAxis?.rawValue).toBeCloseTo(RADAR_REF_BASE.defense * (1 + 0.6 + 0.6) + 600, 5);
  });

  it('L-12: 原型键 suitId (toString/constructor/__proto__/valueOf) 全链路零函数/对象穿透、零崩溃', () => {
    const protoKeys = ['toString', 'constructor', '__proto__', 'valueOf'] as const;
    for (const protoKey of protoKeys) {
      expect(soulDisplayIdentity({ suitId: protoKey, name: '' })).toEqual({
        name: '未识别御魂',
        soulIcon: null,
      });
      expect(suitNameOf(protoKey, '未知')).toBe('未知');
      expect(suitNameById[protoKey]).toBeUndefined();
      expect(soulInnateAttrs(makeMaxSoul('x', protoKey, 1, 0.1))).toBe(false);
      const dropHint = getSoulDropHint(protoKey);
      expect(typeof dropHint.suitName).toBe('string');
      expect(dropHint.suitName).toBe(`未知套装(${protoKey})`);
      expect(dropHint.sourceType).toBe('shop');
    }

    const pollutedSouls = ([1, 2, 3, 4, 5, 6] as const).map((pos, idx) =>
      makeMaxSoul(`p${pos}`, protoKeys[idx % protoKeys.length], pos, 0.1, { name: '' }),
    );
    const buckets = buildSoulBuckets(pollutedSouls);
    expect(() => analyzeSpeedSouls(buckets)).not.toThrow();
    expect(() => analyzePveHeirlooms(buckets)).not.toThrow();
    expect(() => analyzeAccountRadar(pollutedSouls, { buckets })).not.toThrow();
    const advice = diagnoseLoadoutUpgrade(
      {
        targetId: 'scatter-1',
        targetLabel: '散件一速',
        pieces: pollutedSouls,
        focusKeys: ['speedAdditionVal'],
        mode: 'speed',
      },
      buckets,
    );
    for (const hint of advice.dropHints) {
      expect(typeof hint.suitName).toBe('string');
      expect(typeof hint.summary).toBe('string');
    }
  });
});

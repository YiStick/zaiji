/** @file 板块一（一速御魂）与公共分桶单元测试。 */
import { describe, expect, it } from 'vitest';
import {
  buildSoulBuckets,
  parseSoulRollInfo,
} from '../src/features/soul-analysis/model/soul-buckets';
import { getSoulDropHint } from '../src/features/soul-analysis/model/soul-drop-hints';
import { SPEED_GROUP_ITEMS } from '../src/features/soul-analysis/model/speed-groups';
import { isFullSpeedSoul } from '../src/features/soul-analysis/model/speed-metrics';
import { analyzeSpeedSouls } from '../src/features/soul-analysis/model/speed-solver';
import { OUT_ROLLS, OUT_SUB } from './soul-analysis-embryo-fixtures';
import { fullHitRolls, makeMultiSetInventory, makeSoul } from './soul-analysis-speed-fixtures';

describe('公共分桶与原始强化事件解析', () => {
  it('正确解析 0~14 级胚子剩余强化次数，并隔离助势、低星与缺失固有首领', () => {
    const e0 = makeSoul('e0', '300010', 1, { level: 0, randomAttrs: OUT_SUB, rolls: OUT_ROLLS });
    const spdRolls: [string, number][] = Array.from({ length: 4 }, () => ['speedAdditionVal', 2.7]);
    const e14 = makeSoul('e14', '300010', 1, {
      level: 14,
      randomAttrs: { ...OUT_SUB, speedAdditionVal: 13.5 },
      rolls: [...OUT_ROLLS, ...spdRolls],
    });
    expect(parseSoulRollInfo(e0)).toMatchObject({ initialLegs: 4, remainingUpgrades: 5 });
    expect(parseSoulRollInfo(e14)).toMatchObject({ initialLegs: 4, remainingUpgrades: 1 });
    const buckets = buildSoulBuckets([
      e0,
      e14,
      makeSoul('assist', '300100', 1),
      makeSoul('s5', '300010', 1, { star: 5 }),
      makeSoul('boss-bad', '300052', 1, { singleAttr: null }),
    ]);
    expect(buckets.embryos).toHaveLength(2);
    expect(buckets.diagnostics).toMatchObject({
      excludedAssistCount: 1,
      excludedLowStarCount: 1,
      missingInnateCount: 1,
    });
  });
});

describe('板块一：真 17 / 假 17 / 真 16 / 满速 / 四档头尾与 42 项求解', () => {
  it('严格区分真 17（≥17）、假 17（16.5~16.999）、真 16（>16.0）、满速（含 2 号主速）与缺 rattr 未知态', () => {
    const exact16 = makeSoul('exact16', '300010', 1, { randomAttrs: { speedAdditionVal: 16.0 } });
    const true16 = makeSoul('true16', '300010', 1, { randomAttrs: { speedAdditionVal: 16.01 } });
    const pad = { attackAdditionRate: 0.03, maxHpAdditionRate: 0.03, defenseAdditionRate: 0.03 };
    const mkSpd = (uid: string, suit: string, pos: number, main: string, mv: number, spd: number) =>
      makeSoul(uid, suit, pos, {
        mainAttr: main,
        mainVal: mv,
        randomAttrs: { speedAdditionVal: spd, ...pad },
        rolls: fullHitRolls('speedAdditionVal', spd),
      });
    const head17 = mkSpd('head17', '300010', 2, 'speedAdditionVal', 57, 17.2);
    const slot2Atk = mkSpd('slot2-atk', '300010', 2, 'attackAdditionRate', 0.55, 17.1);
    const hitTail = mkSpd('hit-tail', '300019', 4, 'debuffEnhance', 0.55, 16.6);
    const buckets = buildSoulBuckets([exact16, true16, head17, slot2Atk, hitTail]);
    expect(isFullSpeedSoul(buckets.maxSixStar.find((i) => i.uid === 'slot2-atk')!)).toBe(false);
    expect(isFullSpeedSoul(buckets.maxSixStar.find((i) => i.uid === 'exact16')!)).toBeNull();
    const report = analyzeSpeedSouls(buckets);
    expect(SPEED_GROUP_ITEMS).toHaveLength(42);
    expect(new Set(SPEED_GROUP_ITEMS.map((i) => i.id)).size).toBe(42);
    expect(report.groups.resist.map((i) => i.label)).toEqual([
      '共潜',
      '轮入道',
      '恶楼',
      '木魅',
      '返魂香',
    ]);
    expect(report.groups.basic.map((i) => i.id)).toEqual(
      expect.arrayContaining(['basic-300080', 'basic-300012']),
    );
    expect(report.groups.hit.map((i) => i.id)).toContain('hit-300080');
    expect([
      getSoulDropHint('300080').summary,
      getSoulDropHint('300012').summary,
      getSoulDropHint('300081').summary,
    ]).toEqual([
      expect.stringContaining('永生之海'),
      expect.stringContaining('魂土悲鸣'),
      expect.stringContaining('永生之海'),
    ]);
    expect(report.overview).toMatchObject({
      true17Count: 2,
      fake17Count: 1,
      true16Count: 4,
      fullSpeedCount: 2,
      unknownRollCount: 2,
    });
    const ht = report.overview.headTailByThreshold;
    expect(ht.true17.heads.map((h) => h.uid)).toEqual(['head17']);
    expect(ht.fake17.heads).toEqual([]);
    expect(ht.fake17.hitTails.map((t) => t.uid)).toEqual(['hit-tail']);
    expect(ht.full6.hitTails.map((t) => t.uid)).toEqual(['hit-tail']);
  });

  it('散件 1~4 速零复用，正确命中片叶之苇、共潜/轮入道/恶楼抵抗一速、其他套装满速与命抗/满暴约束', () => {
    const souls = makeMultiSetInventory();
    const pure = analyzeSpeedSouls(souls);
    const byId = (id: string) => pure.allItems.find((i) => i.id === id)!;
    const scatterUids = ['scatter-1', 'scatter-2', 'scatter-3', 'scatter-4'].flatMap((id) =>
      byId(id).pieces.map((p) => p.uid),
    );
    expect(new Set(scatterUids).size).toBe(24);
    expect(byId('scatter-1').soulSpeed!).toBeCloseTo(162, 6);
    expect(byId('other-best-set')).toMatchObject({
      status: 'ready',
      resolvedSuitId: '300055',
      resolvedSuitName: '片叶之苇',
    });
    for (const [id, suitId, name] of [
      ['resist-300080', '300080', '共潜'],
      ['resist-300012', '300012', '轮入道'],
      ['resist-300081', '300081', '恶楼'],
      ['resist-300039', '300039', '返魂香'],
    ] as const) {
      const item = byId(id);
      expect(item).toMatchObject({
        status: 'ready',
        resolvedSuitId: suitId,
        resolvedSuitName: name,
      });
      expect(item.pieces.find((p) => p.position === 4)?.mainAttr).toBe('debuffResist');
    }
    const c = analyzeSpeedSouls(souls, {
      hitMode: 'hit_150',
      resistMode: 'res_150',
      offenseMode: 'full_crit',
    });
    const statOf = (id: string) => c.allItems.find((i) => i.id === id)!.extraStatValue!;
    expect(statOf('hit-300010')).toBeGreaterThanOrEqual(1.5);
    for (const id of ['resist-300080', 'resist-300012', 'resist-300081', 'resist-300039']) {
      expect(statOf(id)).toBeGreaterThanOrEqual(1.5);
    }
    expect(statOf('offense-300055')).toBeGreaterThanOrEqual(1.0);
  });
});

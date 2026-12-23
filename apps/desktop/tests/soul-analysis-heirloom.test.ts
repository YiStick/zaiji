/** @file 使用真实 4 副属性 +15 夹具验证首领与普通输出御魂传家宝统计及边界隔离。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { analyzePveHeirlooms } from '../src/features/soul-analysis/model/pve-heirloom';

/** 按初始腿与 5 次强化顺序生成真实 randomAttrs 与 randomAttrRolls。 */
function makeHeirloomSoul(
  uid: string,
  suitId: string,
  pos: number,
  baseAttrs: Record<string, number>,
  initialLegs: readonly string[],
  upgrades: readonly string[],
  singleAttr?: number | null,
): SoulRecord {
  const rolls: Array<[string, number]> = [
    ...initialLegs.map((key): [string, number] => [key, 0.9]),
    ...upgrades.map((key): [string, number] => [key, 0.9]),
  ];
  const randomAttrs: Record<string, number> = {};
  for (const [key] of rolls) {
    randomAttrs[key] = (randomAttrs[key] ?? 0) + (key === 'speedAdditionVal' ? 2.7 : 0.03);
  }
  return {
    uid,
    suitId,
    equipId: (10 + pos) * 10000 + 6,
    strongLevel: 15,
    baseAttrs,
    randomAttrs,
    randomAttrRolls: rolls,
    singleAttr: singleAttr ?? null,
  };
}

/** 常用副属性键别名，保持测试夹具直观可读。 */
const ATK = 'attackAdditionRate';
const CRIT = 'critRateAdditionVal';
const CD = 'critPowerAdditionVal';
const SPD = 'speedAdditionVal';
const HP = 'maxHpAdditionRate';
const DEF = 'defenseAdditionRate';

describe('首领输出与普通输出传家宝统计（真实 4 副属性 +15）', () => {
  it('准确识别 4腿+5手带速全中、3/2有效腿+5手无速纯输出全中，并排除杂腿中 1 强与损坏 rattr', () => {
    const souls: SoulRecord[] = [
      /** 首领-荒骷髅-1号-初始4腿[攻/暴/爆/速]+5强含速：9手带速全中，强化中速故不归无速。 */
      makeHeirloomSoul(
        'boss-9-spd',
        '300052',
        1,
        { attackAdditionVal: 486 },
        [ATK, CRIT, CD, SPD],
        [CD, CD, ATK, CRIT, SPD],
        1,
      ),
      /** 首领-歌伎-4号主攻-真实4腿[攻/暴/爆/生]+5强全中攻暴爆：8手无速纯输出全中（杂腿0强）。 */
      makeHeirloomSoul(
        'boss-8-pure',
        '300077',
        4,
        { attackAdditionRate: 0.55 },
        [ATK, CRIT, CD, HP],
        [ATK, ATK, CRIT, CD, CD],
        4,
      ),
      /** 首领-歌伎-真实4腿[攻/暴/爆/生]+杂腿中1强：必须被无速与带速双双排除。 */
      makeHeirloomSoul(
        'boss-junk-hit',
        '300077',
        1,
        { attackAdditionVal: 486 },
        [ATK, CRIT, CD, HP],
        [ATK, CRIT, CD, CRIT, HP],
        1,
      ),
      /** 首领-土蜘蛛-缺少 singleAttr：标资料不足不计入。 */
      makeHeirloomSoul(
        'boss-no-innate',
        '300050',
        1,
        { attackAdditionVal: 486 },
        [ATK, CRIT, CD, SPD],
        [ATK, CRIT, CD, CRIT, CD],
        null,
      ),
      /** 首领-地震鲶-截断损坏 rattr（仅 3 事件不满足 +15）：标资料不足不计入。 */
      {
        uid: 'boss-bad-roll',
        suitId: '300053',
        equipId: 110006,
        strongLevel: 15,
        baseAttrs: { attackAdditionVal: 486 },
        randomAttrs: { [ATK]: 0.03, [CRIT]: 0.03, [CD]: 0.04 },
        randomAttrRolls: [
          [ATK, 0.8],
          [CRIT, 0.8],
          [CD, 0.8],
        ],
        singleAttr: 1,
      },
      /** 普通-片叶之苇-2号主速-初始3腿[攻/暴/爆]+第1强开速+4强中攻暴爆：8手带速全中，二号主速不归无速。 */
      makeHeirloomSoul(
        'norm-py-8-spd2',
        '300055',
        2,
        { speedAdditionVal: 57 },
        [ATK, CRIT, CD],
        [SPD, ATK, ATK, CRIT, CD],
      ),
      /** 普通-狂骨-6号暴伤-初始3腿[攻/暴/防]+第1强开爆伤+4强中攻暴爆：7手无速纯输出全中。 */
      makeHeirloomSoul(
        'norm-kg-7-pure',
        '300048',
        6,
        { critPowerAdditionVal: 0.89 },
        [ATK, CRIT, DEF],
        [CD, ATK, ATK, CRIT, CD],
      ),
      /** 普通-狂骨-1号-初始4腿[攻/暴/爆/速]+5强全中攻暴爆：同时命中 9 手带速全中与 8 手无速纯输出全中。 */
      makeHeirloomSoul(
        'norm-kg-both',
        '300048',
        1,
        { attackAdditionVal: 486 },
        [ATK, CRIT, CD, SPD],
        [ATK, ATK, CRIT, CD, CD],
      ),
      /** 普通-狂骨-1号-初始3腿[攻/暴/爆]+第1强开生命+4强中攻暴爆：开新腿浪费1次强化，不得计入无速全中。 */
      makeHeirloomSoul(
        'norm-kg-open-junk',
        '300048',
        1,
        { attackAdditionVal: 486 },
        [ATK, CRIT, CD],
        [HP, ATK, CRIT, CD, CD],
      ),
    ];

    const report = analyzePveHeirlooms(souls);
    expect(report.bossOutput.totalWithSpeed).toBe(1);
    expect(report.bossOutput.totalNoSpeed).toBe(1);
    expect(report.bossOutput.speedInclusiveOnlyCount).toBe(1);
    expect(report.bossOutput.withSpeedByRolls).toEqual({ nine: 1, eight: 0, seven: 0 });
    expect(report.bossOutput.noSpeedByRolls).toEqual({ nine: 0, eight: 1, seven: 0 });
    expect(report.bossOutput.insufficientInnateCount).toBe(1);
    expect(report.bossOutput.insufficientRollCount).toBe(1);

    expect(report.normalOutput.totalWithSpeed).toBe(2);
    expect(report.normalOutput.totalNoSpeed).toBe(2);
    expect(report.normalOutput.speedInclusiveOnlyCount).toBe(1);
    expect(report.normalOutput.withSpeedByRolls).toEqual({ nine: 1, eight: 1, seven: 0 });
    expect(report.normalOutput.noSpeedByRolls).toEqual({ nine: 0, eight: 1, seven: 1 });
    expect(report.bossOutput.entries.find((e) => e.soul.uid === 'boss-9-spd')).toMatchObject({
      initialLegs: 4,
      initialNoSpeedLegs: 3,
    });
    expect(report.normalOutput.entries.find((e) => e.soul.uid === 'norm-kg-7-pure')).toMatchObject({
      initialLegs: 3,
      initialNoSpeedLegs: 2,
    });
    expect(report.normalOutput.bySuit.find((s) => s.suitId === '300055')?.suitName).toBe(
      '片叶之苇',
    );
  });
});

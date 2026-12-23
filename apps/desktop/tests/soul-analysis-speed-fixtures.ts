/** @file 板块一（一速御魂）与去提升引擎测试用御魂样本构造器。 */
import type { SoulRecord } from '../src/shared/types/account-types';

/** 各号位默认主属性样本。 */
const DEFAULT_MAINS: Readonly<Record<number, readonly [string, number]>> = {
  1: ['attackAdditionVal', 486],
  2: ['speedAdditionVal', 57],
  3: ['defenseAdditionVal', 104],
  4: ['attackAdditionRate', 0.55],
  5: ['maxHpAdditionVal', 2052],
  6: ['critRateAdditionVal', 0.55],
};

/** 构造六星御魂测试样本。 */
export function makeSoul(
  uid: string,
  suitId: string,
  position: number,
  extra: Partial<{
    level: number;
    star: number;
    mainAttr: string;
    mainVal: number;
    randomAttrs: Record<string, number>;
    rolls: [string, number][] | null;
    singleAttr: number | null;
  }> = {},
): SoulRecord {
  const star = extra.star ?? 6;
  const [fallbackKey, fallbackVal] = DEFAULT_MAINS[position];
  const mainKey = extra.mainAttr ?? fallbackKey;
  const mainVal = extra.mainVal ?? fallbackVal;
  return {
    uid,
    equipId: (10 + position) * 10000 + star,
    suitId: Number(suitId),
    strongLevel: extra.level ?? 15,
    baseAttrs: { [mainKey]: mainVal },
    randomAttrs: extra.randomAttrs ?? { speedAdditionVal: 14 },
    randomAttrRolls: extra.rolls === undefined ? null : extra.rolls,
    singleAttr: extra.singleAttr ?? null,
  };
}

/** 生成 4 腿 +15 全中指定副属性的 9 条真实强化事件。 */
export function fullHitRolls(key: string, totalVal: number): [string, number][] {
  const step = totalVal / 6;
  return [
    [key, step],
    ['attackAdditionRate', 0.03],
    ['maxHpAdditionRate', 0.03],
    ['defenseAdditionRate', 0.03],
    [key, step],
    [key, step],
    [key, step],
    [key, step],
    [key, step],
  ];
}

/** 构造包含招财、返魂香、恶楼、共潜、轮入道、片叶之苇的多套装测试库存。 */
export function makeMultiSetInventory(): SoulRecord[] {
  const souls: SoulRecord[] = [];
  const resistSets: ReadonlyArray<readonly [string, string, number, number]> = [
    ['fhx', '300039', 15.5, 0.18],
    ['elou', '300081', 15.0, 0.2],
    ['gq', '300080', 14.5, 0.18],
    ['lrd', '300012', 14.0, 0.2],
  ];
  for (let pos = 1; pos <= 6; pos++) {
    for (let rank = 0; rank < 4; rank++) {
      souls.push(
        makeSoul(`zc-${pos}-${rank}`, '300010', pos, {
          randomAttrs: {
            speedAdditionVal: 17 - rank,
            debuffEnhance: 0.16,
            debuffResist: 0.16,
            critRateAdditionVal: 0.12,
          },
          mainAttr: pos === 4 && rank === 1 ? 'debuffEnhance' : undefined,
          mainVal: pos === 4 && rank === 1 ? 0.55 : undefined,
        }),
      );
    }
    for (const [prefix, suitId, spd, res] of resistSets) {
      souls.push(
        makeSoul(`${prefix}-${pos}`, suitId, pos, {
          mainAttr: pos === 4 ? 'debuffResist' : undefined,
          mainVal: pos === 4 ? 0.55 : undefined,
          randomAttrs: { speedAdditionVal: spd, debuffResist: res },
        }),
      );
    }
    souls.push(
      makeSoul(`py-${pos}`, '300055', pos, {
        randomAttrs: { speedAdditionVal: 17.5, critRateAdditionVal: 0.15 },
      }),
    );
  }
  return souls;
}

/** 构造「去提升」测试用的狂骨 6 件（3 号位最弱）与 1 颗 3 号位 4 腿 +0 高潜胚子。 */
export function makeUpgradeTestFixture(): { pieces: SoulRecord[]; embryo: SoulRecord } {
  const mkDpsRolls = (hitKey: string): [string, number][] => [
    ['critRateAdditionVal', 0.03],
    ['critPowerAdditionVal', 0.04],
    ['attackAdditionRate', 0.03],
    ['defenseAdditionRate', 0.03],
    [hitKey, 0.03],
    [hitKey, 0.03],
    [hitKey, 0.03],
    [hitKey, 0.03],
    [hitKey, 0.03],
  ];
  const pieces = [1, 2, 3, 4, 5, 6].map((pos) =>
    makeSoul(`kg-${pos}`, '300048', pos, {
      randomAttrs: {
        critRateAdditionVal: pos === 3 ? 0.03 : 0.14,
        critPowerAdditionVal: pos === 3 ? 0.04 : 0.16,
        attackAdditionRate: 0.03,
        defenseAdditionRate: pos === 3 ? 0.18 : 0.03,
      },
      rolls: mkDpsRolls(pos === 3 ? 'defenseAdditionRate' : 'critPowerAdditionVal'),
    }),
  );
  const embryo = makeSoul('kg-e3', '300048', 3, {
    level: 0,
    randomAttrs: {
      critRateAdditionVal: 0.03,
      critPowerAdditionVal: 0.04,
      attackAdditionRate: 0.03,
      speedAdditionVal: 2.8,
    },
    rolls: [
      ['critRateAdditionVal', 0.03],
      ['critPowerAdditionVal', 0.04],
      ['attackAdditionRate', 0.03],
      ['speedAdditionVal', 2.8],
    ],
  });
  return { pieces, embryo };
}

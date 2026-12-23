/** @file 胚子主属性与首领固有属性回归测试用的御魂与雷达样本构造器。 */
import type { SoulRecord } from '../src/shared/types/account-types';
import type { ParsedRadarSoul } from '../src/features/soul-analysis/model/radar-metrics';
import { fullHitRolls, makeSoul } from './soul-analysis-speed-fixtures';

/** 四腿攻暴爆速副属性与原始强化事件模板。 */
export const OUT_SUB = {
  speedAdditionVal: 2.9,
  critRateAdditionVal: 0.03,
  attackAdditionRate: 0.03,
  critPowerAdditionVal: 0.04,
};
export const OUT_ROLLS: [string, number][] = [
  ['speedAdditionVal', 2.9],
  ['critRateAdditionVal', 0.03],
  ['attackAdditionRate', 0.03],
  ['critPowerAdditionVal', 0.04],
];

/** 构造常用输出/速度副属性字典（雷达单测复用）。 */
export function outAttrs(spd: number, atk = 0.03, cr = 0.03, cd = 0.04): Record<string, number> {
  return {
    speedAdditionVal: spd,
    attackAdditionRate: atk,
    critRateAdditionVal: cr,
    critPowerAdditionVal: cd,
  };
}

/** 构造六星御魂测试样本，rolls 按属性次数自动展开。 */
export function makeRadarSoul(
  meta: readonly [string, number, number, number],
  baseAttrs: Record<string, number>,
  randomAttrs: Record<string, number>,
  rolls?: Record<string, number>,
  singleAttr?: number,
): SoulRecord {
  const [uid, suitId, slot, strongLevel] = meta;
  const randomAttrRolls = rolls
    ? Object.entries(rolls).flatMap(([k, n]) =>
        Array.from({ length: n }, (): [string, number] => [k, 0.03]),
      )
    : undefined;
  return {
    uid,
    suitId,
    equipId: (10 + slot) * 10000 + 6,
    strongLevel,
    baseAttrs,
    randomAttrs,
    randomAttrRolls,
    singleAttr,
  };
}

/** 构造一套 6 件含完整 rattr 的满级输出样本。 */
export function fullOutputSet(prefix: string, suitId: number, subSpd = 14): SoulRecord[] {
  const mains: Record<string, number>[] = [
    { attackAdditionVal: 486 },
    { attackAdditionRate: 0.55 },
    { defenseAdditionVal: 104 },
    { attackAdditionRate: 0.55 },
    { maxHpAdditionVal: 2052 },
    { critPowerAdditionVal: 0.89 },
  ];
  const rand = outAttrs(subSpd, 0.06, 0.14, 0.12);
  const counts = outAttrs(1, 2, 2, 3);
  return mains.map((m, i) =>
    makeRadarSoul([`${prefix}-${i + 1}`, suitId, i + 1, 15], m, rand, counts),
  );
}

/** 构造单颗带首领标识的雷达胚子解析对象，用于直接测试 findAxisEmbryos。 */
export function makeParsedRadarEmbryo(
  record: SoulRecord,
  suitName: string,
  isBoss: boolean,
): ParsedRadarSoul {
  const base = record.baseAttrs ?? {};
  const rand = record.randomAttrs ?? {};
  const hitCounts: Record<string, number> = {};
  for (const key of Object.keys(rand)) hitCounts[key] = 1;
  return {
    soul: record,
    uid: String(record.uid),
    suitId: String(record.suitId),
    suitName,
    position: Math.floor((record.equipId ?? 110006) / 10000) - 10,
    star: 6,
    strongLevel: record.strongLevel ?? 0,
    isBoss,
    mainAttrKey: Object.keys(base)[0] ?? null,
    attack: 0,
    attackRate: 0,
    defense: 0,
    defenseRate: 0,
    hp: 0,
    hpRate: 0,
    speed: Number(rand.speedAdditionVal ?? 0),
    subSpeed: Number(rand.speedAdditionVal ?? 0),
    crit: 0,
    critDamage: 0,
    effectHit: 0,
    effectResist: 0,
    hitCounts,
  };
}

/** 构造狂骨×土蜘蛛（6 号位最弱）配装及歪主属性/歪固有/合法 6 号位土蜘蛛胚子集合。 */
export function makeKgtSlot6RegressionFixture(): {
  pieces: SoulRecord[];
  badEmbryos: SoulRecord[];
  goodEmbryos: SoulRecord[];
} {
  const pieces = [1, 2, 3, 4, 5, 6].map((pos) =>
    makeSoul(`kgt-${pos}`, pos >= 5 ? '300050' : '300048', pos, {
      singleAttr: pos >= 5 ? 1 : null,
      randomAttrs: {
        critRateAdditionVal: pos === 6 ? 0.03 : 0.14,
        critPowerAdditionVal: pos === 6 ? 0.04 : 0.16,
        attackAdditionRate: 0.03,
        defenseAdditionRate: 0.03,
      },
      rolls:
        pos === 6
          ? fullHitRolls('defenseAdditionRate', 0.16)
          : fullHitRolls('critPowerAdditionVal', 0.16),
    }),
  );
  const mkTz6 = (uid: string, mainAttr: string, mainVal: number, singleAttr: number) =>
    makeSoul(uid, '300050', 6, {
      level: 0,
      mainAttr,
      mainVal,
      singleAttr,
      randomAttrs: OUT_SUB,
      rolls: OUT_ROLLS,
    });
  const badEmbryos = [
    mkTz6('tz-hp', 'maxHpAdditionRate', 0.1, 1),
    mkTz6('tz-def', 'defenseAdditionRate', 0.1, 1),
    mkTz6('tz-atk', 'attackAdditionRate', 0.1, 1),
    mkTz6('tz-bad-inn', 'critPowerAdditionVal', 0.14, 3),
  ];
  const goodEmbryos = [
    mkTz6('tz-ok-cdmg', 'critPowerAdditionVal', 0.14, 1),
    mkTz6('tz-ok-crit', 'critRateAdditionVal', 0.1, 4),
  ];
  return { pieces, badEmbryos, goodEmbryos };
}

/** 构造雷达轴胚子过滤回归用的 6 号位土蜘蛛与破势样本。 */
export function makeRadarAxisEmbryoSamples(): {
  tzHp: ParsedRadarSoul;
  tzDef: ParsedRadarSoul;
  tzOk: ParsedRadarSoul;
  psCrit: ParsedRadarSoul;
  psHp: ParsedRadarSoul;
} {
  const sub = outAttrs(2.8);
  const rolls = outAttrs(1, 1, 1, 1);
  const defSub = {
    defenseAdditionRate: 0.03,
    critRateAdditionVal: 0.03,
    critPowerAdditionVal: 0.04,
    speedAdditionVal: 2.8,
  };
  const defRolls = {
    defenseAdditionRate: 1,
    critRateAdditionVal: 1,
    critPowerAdditionVal: 1,
    speedAdditionVal: 1,
  };
  return {
    tzHp: makeParsedRadarEmbryo(
      makeRadarSoul(['tz-hp', 300050, 6, 0], { maxHpAdditionRate: 0.1 }, sub, rolls, 1),
      '土蜘蛛',
      true,
    ),
    tzDef: makeParsedRadarEmbryo(
      makeRadarSoul(['tz-def', 300050, 6, 0], { critPowerAdditionVal: 0.14 }, defSub, defRolls, 3),
      '土蜘蛛',
      true,
    ),
    tzOk: makeParsedRadarEmbryo(
      makeRadarSoul(['tz-ok', 300050, 6, 0], { critPowerAdditionVal: 0.14 }, sub, rolls, 1),
      '土蜘蛛',
      true,
    ),
    psCrit: makeParsedRadarEmbryo(
      makeRadarSoul(['ps-crit', 300030, 6, 0], { critRateAdditionVal: 0.1 }, sub, rolls),
      '破势',
      false,
    ),
    psHp: makeParsedRadarEmbryo(
      makeRadarSoul(['ps-hp', 300030, 6, 0], { maxHpAdditionRate: 0.1 }, sub, rolls),
      '破势',
      false,
    ),
  };
}

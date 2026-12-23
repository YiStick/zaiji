/** @file 一键提升筛选三类分栏单测的样本构造器：覆盖速度头尾、PVE 对比与满属性多有效流派。 */
import type { SoulRecord } from '../src/shared/types/account-types';
import { makeSoul } from './soul-analysis-speed-fixtures';

/** 常用副属性键简写常量，避免样本重复展开。 */
const ATK = 'attackAdditionRate';
const DEF = 'defenseAdditionRate';
const HP = 'maxHpAdditionRate';
const CRIT = 'critRateAdditionVal';
const CDMG = 'critPowerAdditionVal';
const SPD = 'speedAdditionVal';
const HIT = 'debuffEnhance';
const RES = 'debuffResist';

/** 由初始副属性与可选追加强化手构造带完整强化事件的测试胚子。 */
function embryo(
  uid: string,
  suitId: string,
  position: number,
  level: number,
  main: readonly [string, number],
  initSub: Record<string, number>,
  extraRolls: ReadonlyArray<readonly [string, number]> = [],
  singleAttr: number | null = null,
): SoulRecord {
  const randomAttrs: Record<string, number> = { ...initSub };
  const rolls: [string, number][] = Object.entries(initSub).map(([k, v]) => [k, v]);
  for (const [k, v] of extraRolls) {
    randomAttrs[k] = (randomAttrs[k] ?? 0) + v;
    rolls.push([k, v]);
  }
  return makeSoul(uid, suitId, position, {
    level,
    mainAttr: main[0],
    mainVal: main[1],
    randomAttrs,
    rolls,
    singleAttr,
  });
}

/** 构造速度赛道排序与过滤回归样本集。 */
export function makeSpeedTabSamples(): SoulRecord[] {
  const pad = { [ATK]: 0.03, [HP]: 0.03, [DEF]: 0.03 };
  return [
    embryo('head-semi', '300010', 2, 6, [SPD, 29], { [SPD]: 2.8, ...pad }, [
      [SPD, 2.8],
      [SPD, 2.8],
    ]),
    embryo('hit-tail', '300019', 4, 0, [HIT, 0.1], { [SPD]: 2.9, ...pad }),
    embryo('res-tail', '300039', 4, 0, [RES, 0.1], { [SPD]: 2.8, ...pad }),
    embryo('four-normal', '300010', 1, 0, ['attackAdditionVal', 81], { [SPD]: 2.9, ...pad }),
    embryo('three-normal', '300010', 1, 0, ['attackAdditionVal', 81], {
      [SPD]: 2.9,
      [ATK]: 0.03,
      [HP]: 0.03,
    }),
    embryo('slot2-atk-bad', '300010', 2, 0, [ATK, 0.1], { [SPD]: 2.9, ...pad }),
    embryo('missed-dead', '300010', 3, 3, ['defenseAdditionVal', 14], { [SPD]: 2.8, ...pad }, [
      [ATK, 0.03],
    ]),
  ];
}

/** 构造 PVE 4 腿多有效压过 3 腿单有效多目标首领的对比样本。 */
export function makePveRankingSamples(): SoulRecord[] {
  return [
    embryo(
      'boss-3leg-1valid',
      '300053',
      1,
      0,
      ['attackAdditionVal', 81],
      { [ATK]: 0.025, [RES]: 0.038, [DEF]: 0.03 },
      [],
      1,
    ),
    embryo('kg-4leg-3valid', '300048', 1, 0, ['attackAdditionVal', 81], {
      [ATK]: 0.03,
      [CRIT]: 0.03,
      [CDMG]: 0.04,
      [SPD]: 2.8,
    }),
  ];
}

/** 构造满属性多有效胚子扫描的正反例样本集。 */
export function makeMultiValidSamples(): SoulRecord[] {
  const dps4 = { [ATK]: 0.03, [CRIT]: 0.03, [CDMG]: 0.04, [SPD]: 2.8 };
  return [
    embryo('mv-4v-core', '300048', 6, 0, [CDMG, 0.14], dps4),
    embryo('mv-4v-semi', '300030', 1, 6, ['attackAdditionVal', 81], dps4, [
      [ATK, 0.03],
      [CRIT, 0.03],
    ]),
    embryo('mv-3v-res', '300039', 4, 0, [RES, 0.1], {
      [SPD]: 2.8,
      [RES]: 0.04,
      [HP]: 0.03,
      attackAdditionVal: 24,
    }),
    embryo('mv-3v-def', '300010', 6, 0, [CRIT, 0.1], {
      [DEF]: 0.03,
      [CRIT]: 0.03,
      [CDMG]: 0.04,
      maxHpAdditionVal: 110,
    }),
    embryo('mv-3v-hp', '300003', 4, 0, [HP, 0.1], {
      [HP]: 0.03,
      [CRIT]: 0.03,
      [CDMG]: 0.04,
      defenseAdditionVal: 8,
    }),
    embryo('mv-3v-hit', '300019', 4, 0, [HIT, 0.1], {
      [SPD]: 2.8,
      [HIT]: 0.04,
      [DEF]: 0.03,
      attackAdditionVal: 24,
    }),
    embryo('mv-3leg-reject', '300048', 1, 0, ['attackAdditionVal', 81], {
      [ATK]: 0.03,
      [CRIT]: 0.03,
      [CDMG]: 0.04,
    }),
    embryo(
      'mv-missed-reject',
      '300048',
      1,
      3,
      ['attackAdditionVal', 81],
      { [ATK]: 0.03, [CRIT]: 0.03, [CDMG]: 0.04, defenseAdditionVal: 8 },
      [['defenseAdditionVal', 8]],
    ),
    embryo('mv-bad-main-reject', '300050', 6, 0, [HP, 0.1], dps4, [], 1),
    embryo('mv-bad-innate-reject', '300050', 1, 0, ['attackAdditionVal', 81], dps4, [], 3),
  ];
}

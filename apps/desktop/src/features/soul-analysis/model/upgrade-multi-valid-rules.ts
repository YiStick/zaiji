/** @file 「一键提升筛选 · 满属性多有效胚子」主流流派约束与核心套装优先级表。 */
import type { EmbryoAttrConstraints } from './upgrade-advisor-types';

/** 副属性与主属性字段键常量。 */
const ATK = 'attackAdditionRate';
const DEF = 'defenseAdditionRate';
const HP = 'maxHpAdditionRate';
const CRIT = 'critRateAdditionVal';
const CDMG = 'critPowerAdditionVal';
const SPD = 'speedAdditionVal';
const HIT = 'debuffEnhance';
const RES = 'debuffResist';

/** 主流核心套装优先加分集合（一线核心套 +30，常用功能/次核心套 +15）。 */
const CORE_SUIT_TIER1 = new Set([
  '300048',
  '300086',
  '300055',
  '300083',
  '300030',
  '300022',
  '300036',
  '300010',
  '300019',
  '300079',
  '300052',
  '300077',
  '300050',
  '300053',
  '300051',
]);
const CORE_SUIT_TIER2 = new Set([
  '300074',
  '300031',
  '300090',
  '300085',
  '300039',
  '300034',
  '300073',
  '300035',
  '300012',
  '300003',
  '300021',
  '300023',
  '300076',
  '300029',
  '300026',
  '300094',
  '300095',
]);

/** 单种多有效流派匹配规则声明。 */
export interface MultiValidArchetype {
  /** 流派唯一编号。 */
  readonly id: string;
  /** 该流派全部有效副属性键集合（最多 4 条）。 */
  readonly validKeys: readonly string[];
  /** 必须同时具备的核心副属性键列表。 */
  readonly requiredKeys: readonly string[];
  /** 2/4/6 主属性与首领固有对口校验规则。 */
  readonly constraints: EmbryoAttrConstraints;
  /** 根据实际命中的有效键生成流派短标签（如 `攻暴爆速`、`速命生`）。 */
  readonly buildLabel: (matched: ReadonlySet<string>) => string;
  /** 面向玩家的适用方向说明。 */
  readonly usageHint: string;
}

/** 五大主流 3~4 有效词条胚子流派定义表。 */
export const MULTI_VALID_ARCHETYPES: readonly MultiValidArchetype[] = [
  {
    id: 'atk_crit',
    validKeys: [ATK, CRIT, CDMG, SPD],
    requiredKeys: [ATK, CRIT, CDMG],
    constraints: {
      allowedMainAttrsBySlot: { 2: [ATK, SPD], 4: [ATK], 6: [CRIT, CDMG] },
      allowedInnateAttrs: [ATK, CRIT],
    },
    buildLabel: (matched) => (matched.has(SPD) ? '攻暴爆速' : '攻暴爆'),
    usageHint: '通用攻暴输出 / 速攻爆',
  },
  {
    id: 'spd_hit',
    validKeys: [SPD, HIT, HP, DEF],
    requiredKeys: [SPD, HIT],
    constraints: {
      allowedMainAttrsBySlot: { 2: [SPD], 4: [HIT], 6: [HP, DEF] },
      allowedInnateAttrs: [HIT, HP, DEF],
    },
    buildLabel: (matched) => {
      if (matched.has(HP) && matched.has(DEF)) return '速命生防';
      return matched.has(HP) ? '速命生' : '速命防';
    },
    usageHint: '速命控制 / 命中功能辅助',
  },
  {
    id: 'spd_res',
    validKeys: [SPD, RES, HP, DEF],
    requiredKeys: [SPD, RES],
    constraints: {
      allowedMainAttrsBySlot: { 2: [SPD], 4: [RES], 6: [HP, DEF] },
      allowedInnateAttrs: [RES, HP, DEF],
    },
    buildLabel: (matched) => {
      if (matched.has(HP) && matched.has(DEF)) return '速抗生防';
      return matched.has(HP) ? '速抗生' : '速抗防';
    },
    usageHint: '速抗驱散 / 抵抗功能辅助',
  },
  {
    id: 'def_crit',
    validKeys: [DEF, CRIT, CDMG, SPD],
    requiredKeys: [DEF, CRIT, CDMG],
    constraints: {
      allowedMainAttrsBySlot: { 2: [DEF, SPD], 4: [DEF], 6: [CRIT, CDMG] },
      allowedInnateAttrs: [DEF, CRIT],
    },
    buildLabel: (matched) => (matched.has(SPD) ? '防暴爆速' : '防暴爆'),
    usageHint: '防御输出 / 云间不见岳',
  },
  {
    id: 'hp_crit',
    validKeys: [HP, CRIT, CDMG, SPD],
    requiredKeys: [HP, CRIT, CDMG],
    constraints: {
      allowedMainAttrsBySlot: { 2: [HP, SPD], 4: [HP], 6: [CRIT, CDMG] },
      allowedInnateAttrs: [HP, CRIT],
    },
    buildLabel: (matched) => (matched.has(SPD) ? '生暴爆速' : '生暴爆'),
    usageHint: '生命暴伤 / 盾奶输出',
  },
];

/** 按套装主流程度返回排序加分。@param suitId 套装编号。@returns 主流套装优先级分。 */
export function multiValidSuitBonus(suitId: string): number {
  if (CORE_SUIT_TIER1.has(suitId)) return 30;
  if (CORE_SUIT_TIER2.has(suitId)) return 15;
  return 0;
}

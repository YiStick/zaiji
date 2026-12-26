/** @file 定义 8 项有效属性常量、合规号位主属性模板与 8 条 L3 同主属性双叠兜底规则。 */
import { SOUL_SLOT_MAIN_OPTIONS, type SlotMainPair, type SoulRuleGroup } from './rule-preset-types';

/** 8 项有效属性与 3 项固定属性键名简写。 */
export const STAT = {
  CRIT: 'critRateAdditionVal',
  CDMG: 'critPowerAdditionVal',
  ATK: 'attackAdditionRate',
  HP: 'maxHpAdditionRate',
  DEF: 'defenseAdditionRate',
  SPD: 'speedAdditionVal',
  HIT: 'debuffEnhance',
  RES: 'debuffResist',
  ATK_F: 'attackAdditionVal',
  DEF_F: 'defenseAdditionVal',
  HP_F: 'maxHpAdditionVal',
} as const;

const pair = (slot: number, main: string): SlotMainPair => ({ slot, main });
const fixed135: readonly SlotMainPair[] = [
  pair(1, STAT.ATK_F),
  pair(3, STAT.DEF_F),
  pair(5, STAT.HP_F),
];
const allSlotMainPairs: readonly SlotMainPair[] = [1, 2, 3, 4, 5, 6].flatMap((slot) =>
  (SOUL_SLOT_MAIN_OPTIONS[slot] ?? []).map((main) => ({ slot, main })),
);

/** 合规号位主属性组合（严格遵守 P2 同主属性一致律，覆盖 6 攻输出与 2 速速命/速抗）。 */
export const SLOT_PRESETS = {
  a1: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.ATK),
    pair(4, STAT.ATK),
    pair(6, STAT.CRIT),
    pair(6, STAT.CDMG),
    pair(6, STAT.ATK),
  ],
  a2: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.ATK),
    pair(4, STAT.ATK),
    pair(4, STAT.HIT),
    pair(6, STAT.CRIT),
    pair(6, STAT.CDMG),
    pair(6, STAT.ATK),
  ],
  a2HitOnly: [pair(4, STAT.HIT)],
  a3: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.ATK),
    pair(2, STAT.HP),
    pair(4, STAT.ATK),
    pair(4, STAT.HP),
    pair(6, STAT.CDMG),
    pair(6, STAT.ATK),
  ],
  a3Atk: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.ATK),
    pair(4, STAT.ATK),
    pair(6, STAT.CDMG),
    pair(6, STAT.ATK),
  ],
  a3Hp: [...fixed135, pair(2, STAT.SPD), pair(2, STAT.HP), pair(4, STAT.HP), pair(6, STAT.CDMG)],
  a4Main: [pair(2, STAT.HP), pair(4, STAT.HP), pair(6, STAT.HP)],
  a4Full: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.HP),
    pair(4, STAT.HP),
    pair(6, STAT.HP),
    pair(6, STAT.CRIT),
    pair(6, STAT.CDMG),
  ],
  a5Main: [pair(2, STAT.DEF), pair(4, STAT.DEF), pair(6, STAT.DEF)],
  a5Full: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.DEF),
    pair(4, STAT.DEF),
    pair(6, STAT.DEF),
    pair(6, STAT.CRIT),
    pair(6, STAT.CDMG),
  ],
  a6: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.ATK),
    pair(2, STAT.HP),
    pair(4, STAT.RES),
    pair(4, STAT.ATK),
    pair(6, STAT.CRIT),
    pair(6, STAT.CDMG),
    pair(6, STAT.ATK),
  ],
  a7: [...fixed135, pair(2, STAT.SPD), pair(2, STAT.ATK), pair(4, STAT.ATK), pair(6, STAT.ATK)],
  a8: [...fixed135, pair(2, STAT.SPD), pair(2, STAT.DEF), pair(4, STAT.DEF), pair(6, STAT.DEF)],
  a9: [...fixed135, pair(2, STAT.SPD), pair(4, STAT.HIT), pair(6, STAT.HP), pair(6, STAT.DEF)],
  a9SpdHit: [pair(2, STAT.SPD), pair(4, STAT.HIT)],
  a9HitOnly: [pair(4, STAT.HIT)],
  a10: [...fixed135, pair(2, STAT.SPD), pair(4, STAT.RES), pair(6, STAT.HP), pair(6, STAT.DEF)],
  a10SpdRes: [pair(2, STAT.SPD), pair(4, STAT.RES)],
  a10ResOnly: [pair(4, STAT.RES)],
  a11: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.HP),
    pair(2, STAT.DEF),
    pair(4, STAT.HP),
    pair(4, STAT.DEF),
    pair(6, STAT.HP),
    pair(6, STAT.DEF),
    pair(6, STAT.CRIT),
  ],
  a12: [
    ...fixed135,
    pair(2, STAT.SPD),
    pair(2, STAT.ATK),
    pair(2, STAT.HP),
    pair(4, STAT.ATK),
    pair(4, STAT.HP),
    pair(6, STAT.CRIT),
    pair(6, STAT.CDMG),
    pair(6, STAT.ATK),
  ],
  all: allSlotMainPairs,
} as const;

/** 生成 9 条跨全套装 L3 `A14` 兜底规则：8 条 2/4/6 同主属性双叠 + 1 条 1/3/5 通用速度散件，确保全号位速度强化永不判歪。@returns L3 规则组列表。 */
export function buildA14FallbackGroups(): SoulRuleGroup[] {
  const entries: ReadonlyArray<
    readonly [string, string, readonly SlotMainPair[], string, readonly string[]]
  > = [
    ['hit', '4号双命中散件', [pair(4, STAT.HIT)], STAT.HIT, ['命中尾散件', '控制散件']],
    ['res', '4号双抵抗散件', [pair(4, STAT.RES)], STAT.RES, ['抵抗尾散件', '反手散件']],
    [
      'atk',
      '2/4/6号双攻散件',
      [pair(2, STAT.ATK), pair(4, STAT.ATK), pair(6, STAT.ATK)],
      STAT.ATK,
      ['食灵散件', '帝释天散件'],
    ],
    [
      'hp',
      '2/4/6号双生散件',
      [pair(2, STAT.HP), pair(4, STAT.HP), pair(6, STAT.HP)],
      STAT.HP,
      ['书翁散件', '生存散件'],
    ],
    [
      'def',
      '2/4/6号双防散件',
      [pair(2, STAT.DEF), pair(4, STAT.DEF), pair(6, STAT.DEF)],
      STAT.DEF,
      ['不见岳散件', '入内雀散件'],
    ],
    ['crit', '6号双暴散件', [pair(6, STAT.CRIT)], STAT.CRIT, ['补暴散件']],
    ['cdmg', '6号双暴伤散件', [pair(6, STAT.CDMG)], STAT.CDMG, ['因幡暴伤散件', '季散件']],
    ['spd', '2号双速散件', [pair(2, STAT.SPD)], STAT.SPD, ['一速速度头']],
    ['spd-135', '1/3/5号通用速度散件', fixed135, STAT.SPD, ['散件配速', '一速散件']],
  ];
  return entries.map(([key, label, pairs, stat, heroes]) => ({
    id: `fallback-a14-${key}`,
    name: `A14 ${label}`,
    enabled: true,
    description:
      key === 'spd-135'
        ? 'L3 全号位速度兜底：1/3/5号位无专属流派时仍将速度强化视为有效词条。'
        : `L3 同主属性一致兜底：${label}以同项副属性与速度为有效词条。`,
    setNames: [],
    slotMainPairs: [...pairs],
    innateStats: [],
    coreSubstats: [stat],
    generalSubstats: stat === STAT.SPD ? [] : [STAT.SPD],
    requiredAllSubstats: [],
    forbiddenSubstats: [],
    minEffectiveScore: 5,
    minEffectiveUpgrades: 3,
    extremeSingleAttr: false,
    archetype: 'A14',
    heroes: [...heroes],
    ruleTier: 'L3',
  }));
}

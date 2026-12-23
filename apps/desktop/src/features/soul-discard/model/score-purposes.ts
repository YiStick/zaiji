/** @file 落实规则第 4 节的结构用途；转换与非单调技能不使用通用权重冒充实战。 */
import type { ScorePurpose } from './discard-types';

/** attack、hp、defense、crit、damage、speed、hit、resist 对应游戏副属性字段。 */
const attack = 'attackAdditionRate';
const hp = 'maxHpAdditionRate';
const defense = 'defenseAdditionRate';
const crit = 'critRateAdditionVal';
const damage = 'critPowerAdditionVal';
const speed = 'speedAdditionVal';
const hit = 'debuffEnhance';
const resist = 'debuffResist';

/** 清理初筛同时计算所有用途；不会因只查看输出用途就清掉命中、抵抗或生命品。 */
export const scorePurposes: readonly ScorePurpose[] = [
  { id: 'attack', name: '攻击输出（不计速度）', keys: [attack, crit, damage] },
  { id: 'fastAttack', name: '攻击输出（计速度）', keys: [attack, crit, damage, speed] },
  { id: 'hp', name: '生命输出／生命暴击治疗', keys: [hp, crit, damage] },
  { id: 'defense', name: '防御输出／防御暴击治疗', keys: [defense, crit, damage] },
  { id: 'fastHp', name: '带速生命输出／治疗', keys: [hp, crit, damage, speed] },
  { id: 'fastDefense', name: '带速防御输出／治疗', keys: [defense, crit, damage, speed] },
  { id: 'healHp', name: '生命治疗（不暴击）', keys: [hp] },
  { id: 'healAttack', name: '攻击治疗（不暴击）', keys: [attack] },
  { id: 'healDefense', name: '防御治疗（不暴击）', keys: [defense] },
  { id: 'fastHeal', name: '带速生命治疗（不暴击）', keys: [hp, speed] },
  { id: 'speed', name: '极速', keys: [speed] },
  { id: 'hit', name: '速命', keys: [speed, hit] },
  { id: 'resist', name: '速抗', keys: [speed, resist] },
  { id: 'maxAttack', name: '极攻', keys: [attack] },
  { id: 'maxHp', name: '极生', keys: [hp] },
  { id: 'maxDefense', name: '极防', keys: [defense] },
  { id: 'maxDamage', name: '极暴伤', keys: [damage] },
  { id: 'maxHit', name: '极命中', keys: [hit] },
  { id: 'maxResist', name: '极抵抗', keys: [resist] },
  { id: 'conversion', name: '命中转攻参考', keys: [attack, crit, damage, hit] },
];

/** 可核实的普通主副属性；固定值保留实际极值保护，不计入通用输出结构手数。 */
export const knownAttributeKeys = new Set([
  attack,
  hp,
  defense,
  crit,
  damage,
  speed,
  hit,
  resist,
  'attackAdditionVal',
  'maxHpAdditionVal',
  'defenseAdditionVal',
]);

/** 解释当前评分用途。@param purpose 用途编号或 best。@returns 玩家可理解的分数口径。 */
export function scorePurposeDescription(purpose: string): string {
  if (purpose === 'best')
    return '按当前套装、号位、主属性匹配有效用途，再取适用用途最高分。有效副属性每次生成或强化计 1 分，主属性与首领固有属性不加作次数。';
  /** labels 与 selected 分别为字段中文名和当前用途，未知用途不猜测。 */
  const labels: Record<string, string> = {
    [attack]: '攻击加成',
    [hp]: '生命加成',
    [defense]: '防御加成',
    [crit]: '暴击',
    [damage]: '暴击伤害',
    [speed]: '速度',
    [hit]: '效果命中',
    [resist]: '效果抵抗',
  };
  const selected = scorePurposes.find((entry) => entry.id === purpose);
  return selected
    ? `${selected.name}：计入${selected.keys.map((key) => labels[key]).join('、')}。这些副属性每次生成或强化计 1 分，主属性不加分。这是通用参考分，只改变查看范围，不替代作者用途条件。`
    : '评分用途未知';
}

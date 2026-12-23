/** @file 定义 8 套助势御魂（默认 P0 独立保护；开启 includeAssist 时按专属方向评估）的逐套规则。 */
import { buildSetGroup, type SetArchetypeSpec } from './soul-set-builder';
import type { SoulRuleGroup } from './rule-preset-types';

const assist = (code: SetArchetypeSpec['code'], label: string): readonly [SetArchetypeSpec] => [
  {
    code,
    tier: 'L1',
    heroes: [`助势${label}方向`],
    note: `助势六件套（${label}向），默认 P0 独立保护。`,
  },
];

/** 4.9 助势御魂（8 套）。 */
const ASSIST_SET_SPECS: Readonly<Record<string, readonly SetArchetypeSpec[]>> = {
  村正: assist('A1', '攻击'),
  要石: assist('A8', '防御'),
  御神木: assist('A11', '生命'),
  见切斩: assist('A1', '暴击'),
  罗刹: assist('A3', '暴伤'),
  神足: assist('A13', '极速'),
  见谛道: assist('A9', '命中'),
  空蝉: assist('A10', '抵抗'),
};

/** 展开 8 套助势御魂规则组。@returns 规则组数组。 */
export function buildAssistSetRuleGroups(): SoulRuleGroup[] {
  return Object.entries(ASSIST_SET_SPECS).flatMap(([setName, specs]) =>
    specs.map((spec) => buildSetGroup(setName, spec)),
  );
}

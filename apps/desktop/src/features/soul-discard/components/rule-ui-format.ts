/** @file 御魂规则双视图编辑器纯格式化工具：9 类套装分组、号位主属性摘要、档位摘要与联合检索。 */
import { SOUL_ARCHETYPE_MAP } from '../model/soul-archetypes';
import {
  SOUL_ALL_SET_GROUPS,
  SOUL_ATTR_LABELS,
  type SlotMainPair,
  type SoulRuleGroup,
  type SoulRulePreset,
  type SoulSetOption,
} from '../model/rule-preset-types';

/** 套装浏览区 9 个分类页签键值。 */
export type SetCategoryTabKey =
  'all' | 'crit' | 'atk' | 'hp' | 'def' | 'hit' | 'res' | 'boss' | 'assist';

/** 9 分类页签定义（暴击伤害「无刀取」归入暴击分类，覆盖全量 78 套）。 */
export const SET_CATEGORY_TABS: ReadonlyArray<{
  readonly key: SetCategoryTabKey;
  readonly label: string;
  readonly directions: readonly string[];
}> = [
  { key: 'all', label: '全部', directions: [] },
  { key: 'crit', label: '暴击', directions: ['暴击套', '暴击伤害'] },
  { key: 'atk', label: '攻击', directions: ['攻击套'] },
  { key: 'hp', label: '生命', directions: ['生命套'] },
  { key: 'def', label: '防御', directions: ['防御套'] },
  { key: 'hit', label: '命中', directions: ['命中套'] },
  { key: 'res', label: '抵抗', directions: ['抵抗套'] },
  { key: 'boss', label: '首领', directions: ['首领御魂'] },
  { key: 'assist', label: '助势', directions: ['助势御魂'] },
];

/** 全量 78 套御魂平铺只读列表。 */
export const ALL_SOUL_SETS: readonly SoulSetOption[] = [
  ...SOUL_ALL_SET_GROUPS.ordinary,
  ...SOUL_ALL_SET_GROUPS.boss,
  ...SOUL_ALL_SET_GROUPS.assist,
];

/** 按名称索引 78 套元数据。 */
export const SOUL_SET_BY_NAME: ReadonlyMap<string, SoulSetOption> = new Map(
  ALL_SOUL_SETS.map((item) => [item.name, item]),
);

/** 简洁主属性短称，用于流派卡片内号位摘要排版。 */
const SHORT_MAIN_LABELS: Readonly<Record<string, string>> = {
  attackAdditionVal: '攻',
  defenseAdditionVal: '防',
  maxHpAdditionVal: '生',
  speedAdditionVal: '速',
  attackAdditionRate: '攻',
  maxHpAdditionRate: '生',
  defenseAdditionRate: '防',
  debuffEnhance: '效果命中',
  debuffResist: '效果抵抗',
  critRateAdditionVal: '暴',
  critPowerAdditionVal: '暴伤',
};

/**
 * 将号位×主属性列表压缩为玩家易读的紧凑摘要（如 `1/3/5 · 2速 · 4效果命中 · 6生/防`）。
 * @param pairs 规则组绑定的号位主属性数组。
 * @returns 紧凑中文摘要。
 */
export function formatSlotMainSummary(pairs: readonly SlotMainPair[]): string {
  if (pairs.length === 0) return '全号位任意主属性';
  const bySlot = new Map<number, string[]>();
  for (const pair of pairs) {
    const label = SHORT_MAIN_LABELS[pair.main] ?? SOUL_ATTR_LABELS[pair.main] ?? pair.main;
    const list = bySlot.get(pair.slot) ?? [];
    if (!list.includes(label)) list.push(label);
    bySlot.set(pair.slot, list);
  }
  const fixedSlots = [1, 3, 5].filter((slot) => bySlot.has(slot));
  const parts: string[] = [];
  if (fixedSlots.length > 0) parts.push(fixedSlots.join('/'));
  for (const slot of [2, 4, 6]) {
    const mains = bySlot.get(slot);
    if (mains?.length) parts.push(`${slot}${mains.join('/')}`);
  }
  return parts.join(' · ');
}

/**
 * 生成左侧栏练度档位卡片的一行直白策略摘要。
 * @param preset 规则方案。
 * @returns 档位摘要文案。
 */
export function summarizePresetPolicy(preset: SoulRulePreset): string {
  const { allow2Legs, allow3Legs, redundancyCount } = preset.upgradePolicy;
  const legLabel =
    allow2Legs === 'never' && allow3Legs === 'never'
      ? '仅满4腿 · 非瘸腿'
      : allow2Legs === 'never' && allow3Legs === 'full-only'
        ? '满4腿为主 · 3腿全中留'
        : '兼顾3腿 · 新手过渡';
  return `${legLabel} · 同款≥${redundancyCount}件降级`;
}

/**
 * 判断规则组是否命中联合搜索关键词（同时匹配套装名、流派名/代码、代表式神名与说明）。
 * @param group 规则组。
 * @param keyword 已去空格的小写搜索词。
 * @returns 是否命中。
 */
export function matchesRuleSearch(group: SoulRuleGroup, keyword: string): boolean {
  if (!keyword) return true;
  if (group.name.toLowerCase().includes(keyword)) return true;
  if (group.description.toLowerCase().includes(keyword)) return true;
  if (group.setNames.some((name) => name.toLowerCase().includes(keyword))) return true;
  if (group.archetype) {
    const def = SOUL_ARCHETYPE_MAP[group.archetype];
    if (
      group.archetype.toLowerCase().includes(keyword) ||
      def.name.toLowerCase().includes(keyword) ||
      def.shortLabel.toLowerCase().includes(keyword)
    ) {
      return true;
    }
  }
  return (group.heroes ?? []).some((hero) => hero.toLowerCase().includes(keyword));
}

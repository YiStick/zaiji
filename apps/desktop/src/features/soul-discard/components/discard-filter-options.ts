/** @file +15 满级整理筛选条使用的静态选项常量与下拉字段映射，复用 @zaiji/ui ChoiceOption 契约。 */
import type { ChoiceOption } from '@zaiji/ui';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
import {
  SOUL_ATTR_LABELS,
  SOUL_INNATE_STAT_OPTIONS,
  type SoulArchetypeCode,
} from '../model/rule-preset-types';
import { SOUL_ARCHETYPES } from '../model/soul-archetypes';

/** 固定号位胶囊顺序。 */
export const DISCARD_POSITION_OPTIONS = ['', '1', '2', '3', '4', '5', '6'] as const;

/** 初始腿数筛选选项。 */
export const INITIAL_LEGS_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部底子' },
  { value: '2', label: '2腿双瘸腿' },
  { value: '3', label: '3腿单瘸腿' },
  { value: '4', label: '4腿满腿' },
];

/** 有效强化次数筛选选项。 */
export const EFFECTIVE_UPGRADES_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部次数' },
  { value: '0', label: '0 次' },
  { value: '1', label: '1 次' },
  { value: '2', label: '2 次' },
  { value: '3', label: '3 次' },
  { value: '4', label: '4 次' },
  { value: '5', label: '5 次' },
];

/** 主属性筛选选项。 */
export const MAIN_ATTR_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部主属性' },
  ...Object.entries(SOUL_ATTR_LABELS).map(([key, label]) => ({ value: key, label })),
];

/** 首领固有属性筛选选项。 */
export const INNATE_STAT_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '不限固有' },
  ...SOUL_INNATE_STAT_OPTIONS.map((opt) => ({ value: opt.key, label: opt.label })),
];

/** 式神流派筛选选项（附代表式神辅助说明，支持在可搜索下拉中按流派或式神名快速检索）。 */
export const ARCHETYPE_FILTER_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部流派' },
  ...SOUL_ARCHETYPES.map((item) => ({
    value: item.code,
    label: item.shortLabel,
    description: item.defaultHeroes.slice(0, 3).join(' / '),
  })),
];

/** 候选列表排序方式选项。 */
export const DISCARD_SORT_OPTIONS: readonly ChoiceOption[] = [
  { value: 'severity', label: '强烈建议优先' },
  { value: 'upgrades-asc', label: '有效强化从低到高' },
  { value: 'upgrades-desc', label: '有效强化从高到低' },
  { value: 'speed-desc', label: '副速度从高到低' },
];

/** 下拉字段对应的筛选键集合。 */
export type DiscardSelectFieldKey =
  'initialLegs' | 'effectiveUpgrades' | 'mainAttr' | 'innateStat' | 'archetype' | 'sort';

/** 单个结构化维度下拉字段配置项。 */
export interface DiscardSelectFieldSpec {
  readonly key: DiscardSelectFieldKey;
  readonly label: string;
  readonly options: readonly ChoiceOption[];
  readonly searchable?: boolean;
  readonly searchPlaceholder?: string;
}

/** 6 个结构化维度下拉配置表（统一由 DiscardFilters 渲染为等宽网格，式神流派支持顶框直输检索）。 */
export const DISCARD_SELECT_FIELDS: readonly DiscardSelectFieldSpec[] = [
  { key: 'initialLegs', label: '初始底子', options: INITIAL_LEGS_OPTIONS },
  { key: 'effectiveUpgrades', label: '有效强化', options: EFFECTIVE_UPGRADES_OPTIONS },
  { key: 'mainAttr', label: '主属性', options: MAIN_ATTR_OPTIONS },
  { key: 'innateStat', label: '首领固有', options: INNATE_STAT_OPTIONS },
  {
    key: 'archetype',
    label: '式神流派',
    options: ARCHETYPE_FILTER_OPTIONS,
    searchable: true,
    searchPlaceholder: '搜流派或代表式神…',
  },
  { key: 'sort', label: '排序方式', options: DISCARD_SORT_OPTIONS },
];

/**
 * 按字段键返回更新后的筛选对象，保持严格联合类型并避免直接覆写原对象。
 * @param current 当前筛选状态。
 * @param key 发生变更的下拉字段键。
 * @param next 下拉选中的新值。
 * @returns 更新后的新筛选对象。
 */
export function applyDiscardSelectFilter(
  current: RuleDiscardFilters,
  key: DiscardSelectFieldKey,
  next: string,
): RuleDiscardFilters {
  switch (key) {
    case 'initialLegs':
      return { ...current, initialLegs: next as RuleDiscardFilters['initialLegs'] };
    case 'effectiveUpgrades':
      return { ...current, effectiveUpgrades: next as RuleDiscardFilters['effectiveUpgrades'] };
    case 'mainAttr':
      return { ...current, mainAttr: next };
    case 'innateStat':
      return { ...current, innateStat: next };
    case 'archetype':
      return { ...current, archetype: next as '' | SoulArchetypeCode };
    case 'sort':
      return { ...current, sort: next as RuleDiscardFilters['sort'] };
  }
}

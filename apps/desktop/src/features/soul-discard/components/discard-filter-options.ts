/** @file +15 满级整理筛选条使用的静态选项常量，复用 @zaiji/ui ChoiceOption 契约。 */
import type { ChoiceOption } from '@zaiji/ui';
import { SOUL_ATTR_LABELS, SOUL_INNATE_STAT_OPTIONS } from '../model/rule-preset-types';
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

/** 式神流派筛选选项。 */
export const ARCHETYPE_FILTER_OPTIONS: readonly ChoiceOption[] = [
  { value: '', label: '全部流派' },
  ...SOUL_ARCHETYPES.map((item) => ({ value: item.code, label: item.shortLabel })),
];

/** 候选列表排序方式选项。 */
export const DISCARD_SORT_OPTIONS: readonly ChoiceOption[] = [
  { value: 'severity', label: '强烈建议优先' },
  { value: 'upgrades-asc', label: '有效强化从低到高' },
  { value: 'upgrades-desc', label: '有效强化从高到低' },
  { value: 'speed-desc', label: '副速度从高到低' },
];

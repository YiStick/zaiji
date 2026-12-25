/** @file 套装组合快捷模式（含数据驱动六件套）与表单 SetRule 到引擎的双向转换工具。 */
import type { SetRule } from '../model/recipe-types';
import type { SetGroupRule } from '../model/search-types';
import { isBossSuit, validSetGroupDirections } from '../model/set-groups';

/** 阴阳师配装套装结构（兼容五类经典模式与数据驱动六件套模式）。 */
export type SetPresetMode =
  'four-two' | 'four-attr2' | 'four-boss2' | 'two-two-two' | 'six-piece' | 'scattered';

/** 快捷套装模式展示元信息。 */
export interface SetModeOption {
  /** 模式键。 */
  readonly key: SetPresetMode;
  /** 胶囊按钮文案。 */
  readonly label: string;
}

/** 快捷模式选项清单。 */
export const setPresetModes: readonly SetModeOption[] = [
  { key: 'four-two', label: '4+2 指定' },
  { key: 'four-attr2', label: '4+属性2' },
  { key: 'four-boss2', label: '4+首领2' },
  { key: 'two-two-two', label: '2+2+2' },
  { key: 'six-piece', label: '六件套' },
  { key: 'scattered', label: '散件' },
];

/**
 * 按快捷模式生成初始表单套装规则列表。
 * @param mode 目标模式。
 * @param current 当前已选规则，用于尽量保留主套装选择。
 * @returns 更新后的表单规则列表。
 */
export function buildSetRulesForMode(mode: SetPresetMode, current: SetRule[]): SetRule[] {
  const primary = current[0] ?? { id: '', count: 4, direction: '全部' };
  if (mode === 'six-piece') {
    return [{ ...primary, count: 6, direction: '全部', anyInDirection: false }];
  }
  if (mode === 'scattered') {
    return [
      { id: '', count: 4, direction: '散件', anyInDirection: false },
      { id: '', count: 2, direction: '散件', anyInDirection: false },
    ];
  }
  if (mode === 'four-attr2') {
    return [
      { ...primary, count: 4, anyInDirection: false },
      { id: '', count: 2, direction: '暴击套', anyInDirection: true },
    ];
  }
  if (mode === 'four-boss2') {
    return [
      { ...primary, count: 4, anyInDirection: false },
      { id: '', count: 2, direction: '首领御魂', anyInDirection: true },
    ];
  }
  if (mode === 'two-two-two') {
    return [
      { id: '', count: 2, direction: '暴击套', anyInDirection: true },
      { id: '', count: 2, direction: '暴击套', anyInDirection: true },
      { id: '', count: 2, direction: '攻击套', anyInDirection: true },
    ];
  }
  return [
    { ...primary, count: 4, anyInDirection: false },
    { id: '', count: 2, direction: '全部', anyInDirection: false },
  ];
}

/**
 * 识别当前表单套装规则对应的快捷模式，用于高亮胶囊状态。
 * @param rules 当前套装规则列表。
 * @returns 匹配的模式键。
 */
export function detectSetPresetMode(rules: readonly SetRule[]): SetPresetMode {
  if (rules.length === 1 && rules[0]?.count === 6) return 'six-piece';
  if (rules.length >= 3 && rules.every((rule) => rule.count === 2)) return 'two-two-two';
  if (rules.length > 0 && rules.every((rule) => rule.direction === '散件' && !rule.id)) {
    return 'scattered';
  }
  const second = rules[1];
  if (
    second &&
    second.count === 2 &&
    (second.direction === '首领御魂' || (Boolean(second.id) && isBossSuit(second.id)))
  ) {
    return 'four-boss2';
  }
  if (second?.anyInDirection) return 'four-attr2';
  return 'four-two';
}

/**
 * 将表单 SetRule 列表拆分为引擎接受的具体 sets 与方向组 setGroups。
 * @param rules 表单套装规则。
 * @returns 引擎参数所需的 sets 与 setGroups。
 */
export function splitSetRulesForSearch(rules: readonly SetRule[]): {
  sets: { id: string; count: number }[];
  setGroups: SetGroupRule[];
} {
  const sets: { id: string; count: number }[] = [];
  const setGroups: SetGroupRule[] = [];
  for (const rule of rules) {
    if (rule.anyInDirection) {
      if (
        validSetGroupDirections.includes(rule.direction) &&
        (rule.count === 2 || rule.count === 4)
      ) {
        setGroups.push({ direction: rule.direction, count: rule.count });
      }
      continue;
    }
    if (rule.id) {
      sets.push({ id: rule.id, count: rule.count });
    }
  }
  return { sets, setGroups };
}

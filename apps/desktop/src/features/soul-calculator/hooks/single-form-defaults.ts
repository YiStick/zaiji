/** @file 单式神工作台表单状态结构、默认初始化与引擎 SearchOptions 组装纯函数。 */
import type { LineupHandoffMember } from '../model/lineup-handoff';
import { createPanelBonus, emptyBonus } from '../model/panel';
import type { PanelBonus, PanelStats } from '../model/panel';
import type { SetRule } from '../model/recipe-types';
import { maximumSearchResults } from '../model/search-ranking';
import type { Constraint, DamageBonusMode, Metric, SearchOptions } from '../model/search-types';
import { recommendedMainAttrs } from '../model/target-presets';
import { handoffMemberToSetRules, initialSetRules } from './handoff-mapping';
import { splitSetRulesForSearch } from './set-mode-helpers';

/** 单式神计算表单的统一聚合状态。 */
export interface SingleFormState {
  extra: PanelBonus;
  metric: Metric;
  rules: Constraint[];
  sets: SetRule[];
  mainAttrs: Record<number, string[]>;
  linked: boolean;
  maxLevel: boolean;
  sixStarOnly: boolean;
  unequippedOnly: boolean;
  excludePresets: boolean;
  damageBonusMode: DamageBonusMode;
  kyokotsuOrbs: number;
}

/** 生成单式神表单的游戏默认状态。@returns 初始表单对象。 */
export function createDefaultSingleForm(): SingleFormState {
  return {
    extra: { ...emptyBonus },
    metric: 'damage',
    rules: [{ metric: 'crit', min: 1, max: null }],
    sets: initialSetRules(),
    mainAttrs: recommendedMainAttrs('damage'),
    linked: true,
    maxLevel: true,
    sixStarOnly: false,
    unequippedOnly: false,
    excludePresets: false,
    damageBonusMode: 'panel',
    kyokotsuOrbs: 8,
  };
}

/** 将交接成员转换为单式神表单状态。@param member 交接成员。@returns 完整表单对象。 */
export function handoffMemberToSingleForm(member: LineupHandoffMember): SingleFormState {
  return {
    extra: createPanelBonus(member.extra),
    metric: member.metric,
    rules: member.constraints,
    sets: handoffMemberToSetRules(member),
    mainAttrs: member.mainAttrs,
    linked: false,
    maxLevel: member.maxLevel ?? true,
    sixStarOnly: member.sixStarOnly ?? false,
    unequippedOnly: member.unequippedOnly ?? false,
    excludePresets: member.excludeInPlan ?? false,
    damageBonusMode: member.damageBonusMode ?? 'panel',
    kyokotsuOrbs: member.damageBonusOptions?.kyokotsuOrbs ?? 8,
  };
}

/** 将表单状态、式神裸面板与排除 UID 组装为完整 SearchOptions。 */
export function buildSingleSearchOptions(
  form: SingleFormState,
  base: PanelStats,
  occupiedUids: readonly string[],
): SearchOptions {
  const { sets, setGroups } = splitSetRulesForSearch(form.sets);
  return {
    base,
    extra: form.extra,
    metric: form.metric,
    constraints: form.rules,
    sets,
    setGroups: setGroups.length > 0 ? setGroups : undefined,
    mainAttrs: form.mainAttrs,
    maxLevel: form.maxLevel,
    sixStarOnly: form.sixStarOnly,
    unequippedOnly: form.unequippedOnly,
    excludeInPlan: form.excludePresets,
    excludedUids: occupiedUids.length > 0 ? [...occupiedUids] : undefined,
    damageBonusMode: form.damageBonusMode,
    damageBonusOptions:
      form.damageBonusMode === 'with-set-bonus' ? { kyokotsuOrbs: form.kyokotsuOrbs } : undefined,
    limit: 1000000,
    resultLimit: maximumSearchResults,
  };
}

/** 构造单式神表单各项稳定 setter 映射，供 useSoulCalculator 缓存复用。 */
export function createSingleFormSetters(patchForm: (patch: Partial<SingleFormState>) => void) {
  return {
    setExtra: (extra: PanelBonus) => patchForm({ extra }),
    setRules: (rules: Constraint[]) => patchForm({ rules }),
    setSets: (sets: SetRule[]) => patchForm({ sets }),
    setMainAttrs: (mainAttrs: Record<number, string[]>) => patchForm({ mainAttrs }),
    setMaxLevel: (maxLevel: boolean) => patchForm({ maxLevel }),
    setSixStarOnly: (sixStarOnly: boolean) => patchForm({ sixStarOnly }),
    setUnequippedOnly: (unequippedOnly: boolean) => patchForm({ unequippedOnly }),
    setExcludePresets: (excludePresets: boolean) => patchForm({ excludePresets }),
    setDamageBonusMode: (damageBonusMode: DamageBonusMode) => patchForm({ damageBonusMode }),
    setKyokotsuOrbs: (kyokotsuOrbs: number) => patchForm({ kyokotsuOrbs }),
  };
}

/** 根据目标变化或联动开关变化计算新的表单状态。 */
export function applyMetricOrLinkChange(
  prev: SingleFormState,
  patch: { readonly metric?: Metric; readonly linked?: boolean },
): SingleFormState {
  const metric = patch.metric ?? prev.metric;
  const linked = patch.linked ?? prev.linked;
  return {
    ...prev,
    metric,
    linked,
    mainAttrs: linked ? recommendedMainAttrs(metric) : prev.mainAttrs,
  };
}

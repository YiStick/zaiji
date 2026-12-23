/** @file 连接单式神工作台表单、后台搜索、结果缓存、基线对比与阵容交接导入。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AccountReadState } from '../../account-read/overview';
import { calculationContext, calculationSignature } from '../model/calculation-context';
import { constraintError } from '../model/constraint-validation';
import type { LineupHandoffMember } from '../model/lineup-handoff';
import type { PanelBonus } from '../model/panel';
import type { SetRule } from '../model/recipe-types';
import { cacheableOutcome } from '../model/result-cache';
import type { Constraint, DamageBonusMode, Metric } from '../model/search-types';
import { collectSnapshotOccupiedUids } from '../model/soul-filters';
import { countMissingSoulData } from '../model/soul-data-check';
import { recommendedMainAttrs } from '../model/target-presets';
import { validateOptions } from '../model/validate-options';
import { readCachedCalculation, writeCachedCalculation } from '../services/result-cache-store';
import { evaluateBaselineDiff, extractBaselineLoadouts } from './baseline-loadout';
import {
  buildSingleSearchOptions,
  createDefaultSingleForm,
  handoffMemberToSingleForm,
} from './single-form-defaults';
import type { SingleFormState } from './single-form-defaults';
import { useHeroPanel } from './useHeroPanel';
import { useSoulSearch } from './useSoulSearch';

/** 管理单式神计算状态。@param account 账号快照状态。@returns 表单、结果、对比与任务操作。 */
export function useSoulCalculator(account: AccountReadState) {
  const hero = useHeroPanel(account.data);
  const [form, setForm] = useState<SingleFormState>(createDefaultSingleForm);
  const [last, setLast] = useState(readCachedCalculation);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [resultOpen, setResultOpen] = useState(false);
  const [persisted, setPersisted] = useState(true);
  const [error, setError] = useState('');
  const [needsRead, setNeedsRead] = useState(false);
  const [baselineId, setBaselineId] = useState('');
  const search = useSoulSearch();
  const { cancel, setError: setSearchError } = search;

  const patchForm = useCallback(
    (patch: Partial<SingleFormState>) => setForm((prev) => ({ ...prev, ...patch })),
    [],
  );

  const occupiedUids = useMemo(
    () => (form.excludePresets ? collectSnapshotOccupiedUids(account.data) : []),
    [account.data, form.excludePresets],
  );
  const options = useMemo(
    () => buildSingleSearchOptions(form, hero.base, occupiedUids),
    [form, hero.base, occupiedUids],
  );

  useEffect(() => {
    cancel();
    setError('');
    setSearchError('');
    setNeedsRead(false);
  }, [account.data, options, cancel, setSearchError]);

  const input = useMemo(
    () => ({ data: account.data, hero: hero.selection, edited: hero.edited, options }),
    [account.data, hero.selection, hero.edited, options],
  );
  const changed = !!last && last.signature !== calculationSignature(input);
  const constraintsError = constraintError(form.rules);

  const baselineOptions = useMemo(
    () => extractBaselineLoadouts(account.data, hero.hero?.id),
    [account.data, hero.hero?.id],
  );
  const effectiveBaselineId = useMemo(() => {
    if (baselineId === 'none') return '';
    if (baselineId && baselineOptions.some((item) => item.id === baselineId)) return baselineId;
    return baselineOptions.find((item) => item.matchesHero)?.id ?? '';
  }, [baselineId, baselineOptions]);

  const activeResults =
    last?.outcome.results ?? (last?.outcome.result ? [last.outcome.result] : []);
  const selectedSolution = activeResults[selectedIndex] ?? activeResults[0] ?? null;
  const comparison = useMemo(() => {
    if (!selectedSolution || !effectiveBaselineId) return null;
    const baseOption = baselineOptions.find((item) => item.id === effectiveBaselineId);
    if (!baseOption) return null;
    const snapshotId = account.data?.captured_at ?? account.data?.name ?? 'current';
    return evaluateBaselineDiff(baseOption.pieces, selectedSolution.pieces, options, snapshotId);
  }, [selectedSolution, effectiveBaselineId, baselineOptions, options, account.data]);

  const setMetric = useCallback((metric: Metric): void => {
    setForm((prev) => ({
      ...prev,
      metric,
      mainAttrs: prev.linked ? recommendedMainAttrs(metric) : prev.mainAttrs,
    }));
  }, []);

  const setLinked = useCallback((linked: boolean): void => {
    setForm((prev) => ({
      ...prev,
      linked,
      mainAttrs: linked ? recommendedMainAttrs(prev.metric) : prev.mainAttrs,
    }));
  }, []);

  const resetAll = useCallback((): void => {
    setForm(createDefaultSingleForm());
    setError('');
  }, []);

  const applyHandoffMember = useCallback(
    (member: LineupHandoffMember): void => {
      hero.applyExternal(
        { name: member.heroName, star: member.star, level: member.level, awake: member.awake },
        member.base,
      );
      setForm(handoffMemberToSingleForm(member));
    },
    [hero],
  );

  const calculate = useCallback((): void => {
    if (hero.loading || search.busy) return;
    setNeedsRead(false);
    setSearchError('');
    const souls = account.data?.souls;
    if (!souls) {
      setError('当前快照未读取御魂，请先重新读取账号。');
      return;
    }
    const problem = validateOptions(options, form.sets);
    if (problem) {
      setError(problem);
      return;
    }
    const missing = countMissingSoulData(souls, options);
    if (missing) {
      setNeedsRead(true);
      setError(`当前配方有 ${missing} 件御魂缺少固有属性，无法准确计算。请先重新读取当前账号。`);
      return;
    }
    const context = calculationContext(input);
    setError('');
    search.start(souls, options, (outcome) => {
      const completed = {
        ...context,
        computedAt: new Date().toISOString(),
        outcome: cacheableOutcome(outcome),
      };
      setLast(completed);
      setSelectedIndex(0);
      setPersisted(writeCachedCalculation(completed));
    });
  }, [hero.loading, search, account.data?.souls, options, form.sets, input, setSearchError]);

  /** 稳定包装单项表单更新回调，避免子组件无谓重渲染。 */
  const setters = useMemo(
    () => ({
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
    }),
    [patchForm],
  );

  return {
    hero,
    ...form,
    ...setters,
    setMetric,
    setLinked,
    occupiedCount: occupiedUids.length,
    last,
    selectedIndex,
    setSelectedIndex,
    selectedSolution,
    baselineOptions,
    baselineId: effectiveBaselineId,
    setBaselineId,
    comparison,
    resultOpen,
    setResultOpen,
    changed,
    persisted,
    busy: search.busy,
    progress: search.progress,
    error: error || search.error,
    needsRead,
    constraintsError,
    calculate,
    cancel,
    resetAll,
    applyHandoffMember,
  };
}

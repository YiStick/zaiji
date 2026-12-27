/** @file 连接单式神工作台表单、后台搜索、结果缓存、基线对比与阵容交接导入。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { AccountReadState } from '../../account-read/overview';
import { calculationContext, calculationSignature } from '../model/calculation-context';
import { constraintError } from '../model/constraint-validation';
import { defaultHeroName } from '../model/hero-reference';
import type { LineupHandoffMember } from '../model/lineup-handoff';
import { cacheableOutcome } from '../model/result-cache';
import type { Metric } from '../model/search-types';
import { collectSnapshotOccupiedUids } from '../model/soul-filters';
import { countMissingSoulData } from '../model/soul-data-check';
import { validateOptions } from '../model/validate-options';
import { readCachedCalculation, writeCachedCalculation } from '../services/result-cache-store';
import {
  applyMetricOrLinkChange,
  buildSingleSearchOptions,
  createDefaultSingleForm,
  createSingleFormSetters,
  handoffMemberToSingleForm,
  type SingleFormState,
} from './single-form-defaults';
import { useHeroPanel } from './useHeroPanel';
import { useSoulSearch } from './useSoulSearch';
import { findTeamHeroReference } from './useTeamMemberPanels';

/** 管理单式神计算状态。@param account 账号快照状态。@returns 表单、结果、对比与任务操作。 */
export function useSoulCalculator(account: AccountReadState) {
  const hero = useHeroPanel(account.data);
  const { select: selectHero, applyExternal: applyHeroExternal } = hero;
  const [form, setForm] = useState<SingleFormState>(createDefaultSingleForm);
  const [last, setLast] = useState(readCachedCalculation);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [resultOpen, setResultOpen] = useState(false);
  const [persisted, setPersisted] = useState(true);
  const [error, setError] = useState('');
  const [needsRead, setNeedsRead] = useState(false);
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

  const activeResults =
    last?.outcome.results ?? (last?.outcome.result ? [last.outcome.result] : []);
  const selectedSolution = activeResults[selectedIndex] ?? activeResults[0] ?? null;

  const setMetric = useCallback(
    (metric: Metric) => setForm((prev) => applyMetricOrLinkChange(prev, { metric })),
    [],
  );
  const setLinked = useCallback(
    (linked: boolean) => setForm((prev) => applyMetricOrLinkChange(prev, { linked })),
    [],
  );
  const resetAll = useCallback((): void => {
    selectHero({ name: defaultHeroName });
    setForm(createDefaultSingleForm());
    setError('');
  }, [selectHero]);
  const applyHandoffMember = useCallback(
    (member: LineupHandoffMember): void => {
      const resolvedName =
        findTeamHeroReference(member.heroId, member.heroName)?.name ?? member.heroName;
      const { star, level, awake, base } = member;
      applyHeroExternal({ name: resolvedName, star, level, awake }, base);
      setForm(handoffMemberToSingleForm(member));
    },
    [applyHeroExternal],
  );

  const calculate = useCallback((): void => {
    if (hero.loading || search.busy) return;
    setNeedsRead(false);
    setSearchError('');
    const soulsError = account.data?.errors?.souls?.trim();
    if (soulsError) {
      setNeedsRead(true);
      setError(`当前快照御魂读取失败（${soulsError}），请先重新读取账号。`);
      return;
    }
    const souls = account.data?.souls;
    if (!souls) {
      setNeedsRead(true);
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
    let failed = false;
    const started = search.start(
      souls,
      options,
      (outcome) => {
        const completed = {
          ...context,
          computedAt: new Date().toISOString(),
          outcome: cacheableOutcome(outcome),
        };
        setLast(completed);
        setSelectedIndex(0);
        setPersisted(writeCachedCalculation(completed));
        setResultOpen(true);
      },
      () => {
        failed = true;
        setResultOpen(false);
      },
    );
    if (started && !failed) setResultOpen(true);
  }, [
    hero.loading,
    search,
    account.data?.errors?.souls,
    account.data?.souls,
    options,
    form.sets,
    input,
    setSearchError,
  ]);

  /** 停止当前计算；若尚无上次结果则同步关闭空结果弹框。 */
  const cancelSearch = useCallback((): void => {
    cancel();
    if (!last) setResultOpen(false);
  }, [cancel, last]);

  const setters = useMemo(() => createSingleFormSetters(patchForm), [patchForm]);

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
    cancel: cancelSearch,
    resetAll,
    applyHandoffMember,
  };
}

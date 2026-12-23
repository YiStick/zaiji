/** @file 管理满级整理报告的勾选、手动保留、三档统计、筛选分页与稳定回调，避免单卡勾选重渲染整页。 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { paginationRange } from '../../../shared/pagination';
import type { CandidateCounts } from '../components/DiscardFilters';
import type { RuleEvaluationRow } from '../model/rule-preset-engine';
import { defaultRuleDiscardFilters, filterRuleRows } from '../model/rule-preset-filter';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';

/** 卡片列表支持的每页数量。 */
export type CardPageSize = 8 | 9 | 12;
/** 卡片列表默认每页显示十二项。 */
const DEFAULT_CARD_PAGE_SIZE: CardPageSize = 12;

/** 满级整理报告的可持久化交互状态快照。 */
export interface DiscardReportStateSnapshot {
  readonly selectedIds: readonly string[];
  readonly manualKeptIds: readonly string[];
  readonly filters: RuleDiscardFilters;
}

/** useDiscardReportState 的输入契约。 */
export interface UseDiscardReportStateOptions {
  readonly rows: readonly RuleEvaluationRow[];
  readonly initialSelectedIds?: readonly string[];
  readonly initialManualKeptIds?: readonly string[];
  readonly initialFilters?: RuleDiscardFilters;
  readonly onStateChange?: (state: DiscardReportStateSnapshot) => void;
}

/**
 * 编排满级整理报告的交互状态：使用 Set 提供 O(1) 查询，并稳定回调引用以配合子组件 memo。
 * @param options 规则评估行、初始恢复态与缓存同步回调。
 * @returns 筛选结果、分页切片、候选计数及稳定交互操作。
 */
export function useDiscardReportState({
  rows,
  initialSelectedIds = [],
  initialManualKeptIds = [],
  initialFilters = defaultRuleDiscardFilters,
  onStateChange,
}: UseDiscardReportStateOptions) {
  /** session 保存勾选复核与手动保留集合；filters 保存多维筛选条件。 */
  const [session, setSession] = useState(() => ({
    selected: [...initialSelectedIds],
    kept: [...initialManualKeptIds],
  }));
  const [filters, setFilters] = useState<RuleDiscardFilters>(initialFilters);
  const [page, setPage] = useState(0);
  const [size, setSize] = useState<CardPageSize>(DEFAULT_CARD_PAGE_SIZE);
  const [dialog, setDialog] = useState(false);

  /** 仅在挂载后的真实交互变更时通知外层刷新缓存，避免把回调依赖带入事件处理函数。 */
  const mountedRef = useRef(false);
  const onStateChangeRef = useRef(onStateChange);
  useEffect(() => {
    onStateChangeRef.current = onStateChange;
  }, [onStateChange]);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    onStateChangeRef.current?.({
      selectedIds: session.selected,
      manualKeptIds: session.kept,
      filters,
    });
  }, [session, filters]);

  /** selectedSet 与 keptSet 将每张卡片的选中/保留判定降至 O(1)。 */
  const selectedSet = useMemo(() => new Set(session.selected), [session.selected]);
  const keptSet = useMemo(() => new Set(session.kept), [session.kept]);

  /** counts 统计三档弃置候选数量，仅在评估结果或手动保留变化时重算。 */
  const counts = useMemo<CandidateCounts>(() => {
    let strong = 0;
    let moderate = 0;
    let redundancy = 0;
    for (const row of rows) {
      if (row.status !== 'candidate' || keptSet.has(row.uid)) continue;
      if (row.discardCategory === 'redundancy') redundancy += 1;
      else if (row.discardCategory === 'moderate') moderate += 1;
      else strong += 1;
    }
    return { total: strong + moderate + redundancy, strong, moderate, redundancy };
  }, [rows, keptSet]);

  const filtered = useMemo(
    () => filterRuleRows(rows, filters, session.kept),
    [rows, filters, session.kept],
  );
  const { current, pages } = paginationRange(filtered.length, size, page);
  const pageRows = useMemo(
    () => filtered.slice(current * size, (current + 1) * size),
    [filtered, current, size],
  );

  /** 稳定卡片勾选回调，避免单次点击导致整页卡片引用失效。 */
  const toggleSelect = useCallback((uid: string): void => {
    setSession((previous) => {
      if (previous.kept.includes(uid)) return previous;
      const selected = previous.selected.includes(uid)
        ? previous.selected.filter((item) => item !== uid)
        : [...previous.selected, uid];
      return { ...previous, selected };
    });
  }, []);

  /** 稳定手动保留回调，并同步取消复核勾选。 */
  const toggleKeep = useCallback((uid: string): void => {
    setSession((previous) => {
      const selected = previous.selected.filter((item) => item !== uid);
      const kept = previous.kept.includes(uid)
        ? previous.kept.filter((item) => item !== uid)
        : [...previous.kept, uid];
      return { selected, kept };
    });
  }, []);

  /** 稳定筛选变更回调，更新筛选并回到首页。 */
  const updateFilters = useCallback((next: RuleDiscardFilters): void => {
    setFilters(next);
    setPage(0);
  }, []);

  const clearSelection = useCallback((): void => {
    setSession((previous) => ({ ...previous, selected: [] }));
  }, []);

  const undoManualKept = useCallback((): void => {
    setSession((previous) => ({ ...previous, kept: [] }));
  }, []);

  const handleCardSize = useCallback((next: CardPageSize): void => {
    setSize(next);
    setPage(0);
  }, []);

  const openDialog = useCallback((): void => setDialog(true), []);
  const closeDialog = useCallback((): void => setDialog(false), []);

  return {
    session,
    filters,
    selectedSet,
    keptSet,
    counts,
    filtered,
    pageRows,
    current,
    pages,
    size,
    dialog,
    setPage,
    toggleSelect,
    toggleKeep,
    updateFilters,
    clearSelection,
    undoManualKept,
    handleCardSize,
    openDialog,
    closeDialog,
  };
}

/** @file 管理 +15 满级整理的按账号缓存恢复、快照/规则过期识别、重新分析与交互状态同步。 */
import { useCallback, useEffect, useState } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { DiscardReportStateSnapshot } from '../components/DiscardReport';
import { hasSameSoulFingerprint, indexUniqueLiveSouls } from '../model/rule-preset-batch';
import { analyzeWithRulePreset } from '../model/rule-preset-engine';
import type { RuleAnalysisSummary, RuleEvaluationRow } from '../model/rule-preset-engine';
import { defaultRuleDiscardFilters } from '../model/rule-preset-filter';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
import type { SoulRulePreset } from '../model/rule-preset-types';
import {
  buildDiscardAccountKey,
  buildDiscardPresetSignature,
  buildDiscardSnapshotMeta,
  flushDiscardResultCache,
  formatDiscardAnalyzedTime,
  readDiscardResultCache,
  updateDiscardResultCacheState,
  writeDiscardResultCache,
} from '../services/discard-result-cache';

/** 绑定快照对象、规则版本与缓存恢复状态的分析报告结构。 */
export interface FullLevelReportState {
  readonly accountKey: string;
  readonly snapshot: AccountSnapshot;
  readonly preset: SoulRulePreset;
  readonly rows: readonly RuleEvaluationRow[];
  readonly summary: RuleAnalysisSummary;
  readonly analyzedAt: number;
  readonly restored: boolean;
  readonly stale: boolean;
  readonly initialSelectedIds: readonly string[];
  readonly initialManualKeptIds: readonly string[];
  readonly initialFilters: RuleDiscardFilters;
  readonly version: number;
}

/** 尝试从指定账号缓存还原上次整理报告；若快照或规则已变更则标记为过期但保留展示。 */
function restoreCachedReport(
  accountKey: string,
  snapshot: AccountSnapshot,
  preset: SoulRulePreset,
  version: number,
): FullLevelReportState | null {
  const cached = readDiscardResultCache(accountKey);
  if (!cached) return null;
  const meta = buildDiscardSnapshotMeta(snapshot);
  const presetSig = buildDiscardPresetSignature(preset);
  const stale =
    cached.capturedAt !== meta.capturedAt ||
    cached.snapshotSignature !== meta.snapshotSignature ||
    cached.presetSignature !== presetSig;
  const liveByUid = indexUniqueLiveSouls(snapshot);
  const reboundRows = cached.rows.map((row) => {
    const liveSoul = liveByUid.get(row.uid);
    return liveSoul && hasSameSoulFingerprint(row.soul, liveSoul)
      ? { ...row, soul: liveSoul }
      : row;
  });
  return {
    accountKey,
    snapshot,
    preset,
    rows: reboundRows,
    summary: cached.summary,
    analyzedAt: cached.analyzedAt,
    restored: true,
    stale,
    initialSelectedIds: stale ? [] : cached.selectedIds,
    initialManualKeptIds: cached.manualKeptIds,
    initialFilters: cached.filters,
    version,
  };
}

/**
 * 驱动 +15 满级整理工作区状态：挂载自动恢复上次缓存，快照或规则变更时温和提示且不白屏。
 * @param snapshot 当前角色快照。
 * @param preset 当前生效规则方案。
 * @returns 报告状态、分析触发器与交互缓存回写回调。
 */
export function useFullLevelReviewState(snapshot: AccountSnapshot, preset: SoulRulePreset) {
  /** accountKey 与 trackedAccountKey 共同识别账号切换，确保从无缓存角色切往有缓存角色时也能恢复。 */
  const accountKey = buildDiscardAccountKey(snapshot);
  const [trackedAccountKey, setTrackedAccountKey] = useState(accountKey);
  const [report, setReport] = useState<FullLevelReportState | null>(() =>
    restoreCachedReport(accountKey, snapshot, preset, 1),
  );

  if (trackedAccountKey !== accountKey) {
    setTrackedAccountKey(accountKey);
    setReport(restoreCachedReport(accountKey, snapshot, preset, (report?.version ?? 0) + 1));
  } else if (report && (report.snapshot !== snapshot || report.preset !== preset)) {
    setReport({
      ...report,
      snapshot,
      preset,
      stale: true,
      initialSelectedIds: [],
      version: report.version + 1,
    });
  }

  /** 页面卸载时立即落盘尚未触发防抖写入的勾选与筛选态，避免切页后关闭应用丢状态。 */
  useEffect(() => () => flushDiscardResultCache(), []);

  /** 使用当前方案重新分析 +15 满级库存、清空旧勾选并刷新持久化缓存。 */
  const analyze = useCallback((): void => {
    const result = analyzeWithRulePreset(snapshot, preset);
    const analyzedAt = Date.now();
    const meta = buildDiscardSnapshotMeta(snapshot);
    writeDiscardResultCache({
      version: 1,
      accountKey,
      capturedAt: meta.capturedAt,
      snapshotSignature: meta.snapshotSignature,
      presetId: preset.id,
      presetName: preset.name,
      presetSignature: buildDiscardPresetSignature(preset),
      analyzedAt,
      rows: result.rows,
      summary: result.summary,
      manualKeptIds: [],
      selectedIds: [],
      filters: defaultRuleDiscardFilters,
    });
    setReport((previous) => ({
      accountKey,
      snapshot,
      preset,
      rows: result.rows,
      summary: result.summary,
      analyzedAt,
      restored: false,
      stale: false,
      initialSelectedIds: [],
      initialManualKeptIds: [],
      initialFilters: defaultRuleDiscardFilters,
      version: (previous?.version ?? 0) + 1,
    }));
  }, [accountKey, snapshot, preset]);

  /** isFresh 表示当前报告与快照、规则完全一致；restoredTime 为最近分析时间文本。 */
  const isFresh = Boolean(report && !report.stale);
  const restoredTime = report ? formatDiscardAnalyzedTime(report.analyzedAt) : '';

  /** 仅当报告仍与当前快照/规则匹配时，把手动保留、勾选与筛选状态同步写入缓存。 */
  const handleReportStateChange = useCallback(
    (state: DiscardReportStateSnapshot): void => {
      if (!isFresh) return;
      updateDiscardResultCacheState(accountKey, state);
    },
    [accountKey, isFresh],
  );

  return { report, isFresh, restoredTime, analyze, handleReportStateChange };
}

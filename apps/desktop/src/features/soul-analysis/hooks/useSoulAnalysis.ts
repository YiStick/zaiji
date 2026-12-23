/** @file 「御魂分析」统一状态编排 Hook：进页 0ms 异步读缓存、手动触发全板块 Worker 计算与按需诊断。 */
import { useCallback, useMemo, useRef, useState } from 'react';
import type { AccountSnapshot, SoulRecord } from '../../../shared/types/account-types';
import { createDefaultPveAssistOptions, createDefaultPveMatrixOptions } from '../model/pve-options';
import type { PveAssistOptions, PveMatrixOptions } from '../model/pve-types';
import type { SoulBuckets } from '../model/soul-buckets';
import { buildSoulBuckets } from '../model/soul-buckets';
import { DEFAULT_SPEED_MODES } from '../model/speed-groups';
import type { SpeedSolveModes } from '../model/speed-types';
import { diagnoseLoadoutUpgrade } from '../model/upgrade-advisor';
import type { FullSoulAnalysisSnapshot } from '../services/full-analysis-types';
import { buildFullAnalysisSignature, resolveAnalysisIdentity } from './analysis-helpers';
import { useFullAnalysisRunner } from './useFullAnalysisRunner';
import type {
  InspectLoadoutTarget,
  SoulAnalysisController,
  SoulAnalysisTab,
} from './useSoulAnalysisTypes';

export type {
  InspectLoadoutTarget,
  PveAnalysisState,
  SoulAnalysisController,
  SoulAnalysisDataHealth,
  SoulAnalysisTab,
} from './useSoulAnalysisTypes';

/**
 * 编排当前账号快照下的御魂分析状态：进入页面仅异步读取上次缓存，不阻塞主线程。
 * @param snapshot 当前选中的角色快照（未读取时为 null）。
 * @returns 统一的缓存报告、Worker 调度控制器、抽屉与分享弹窗状态。
 */
export function useSoulAnalysis(snapshot: AccountSnapshot | null): SoulAnalysisController {
  const [activeTab, setActiveTab] = useState<SoulAnalysisTab>('speed');
  const [speedModes, setSpeedModes] = useState<SpeedSolveModes>(DEFAULT_SPEED_MODES);
  const [matrixOptions, setMatrixOptionsRaw] = useState<PveMatrixOptions>(() =>
    createDefaultPveMatrixOptions('389'),
  );
  const [assistOptions, setAssistOptions] = useState<PveAssistOptions>(() =>
    createDefaultPveAssistOptions(),
  );
  const [inspectTarget, setInspectTarget] = useState<InspectLoadoutTarget | null>(null);
  const [upgradeFilterOpen, setUpgradeFilterOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);

  const identity = useMemo(() => resolveAnalysisIdentity(snapshot), [snapshot]);
  const souls = useMemo(() => snapshot?.souls ?? [], [snapshot]);
  const hasSouls = Boolean(snapshot && souls.length > 0);
  const currentSignature = useMemo(
    () => buildFullAnalysisSignature(speedModes, matrixOptions, assistOptions),
    [speedModes, matrixOptions, assistOptions],
  );

  const handleRestoreOptions = useCallback((cached: FullSoulAnalysisSnapshot): void => {
    setSpeedModes(cached.speedModes);
    setMatrixOptionsRaw(cached.matrixOptions);
    setAssistOptions(cached.assistOptions);
  }, []);

  const handleAccountReset = useCallback((): void => {
    setInspectTarget(null);
    setUpgradeFilterOpen(false);
    setShareOpen(false);
  }, []);

  const runner = useFullAnalysisRunner({
    hasSouls,
    accountKey: identity.accountKey,
    capturedAt: identity.capturedAt,
    souls,
    speedModes,
    matrixOptions,
    assistOptions,
    onRestoreOptions: handleRestoreOptions,
    onAccountReset: handleAccountReset,
  });

  const isStale = useMemo(() => {
    if (!runner.report) return false;
    return (
      runner.report.capturedAt !== identity.capturedAt ||
      runner.report.optionsSignature !== currentSignature
    );
  }, [runner.report, identity.capturedAt, currentSignature]);

  /** 仅在用户点击卡片打开详情抽屉时才惰性构建并复用分桶，确保进页 0ms 计算。 */
  const lazyBucketsRef = useRef<{ souls: readonly SoulRecord[]; buckets: SoulBuckets } | null>(
    null,
  );
  const inspectAdvice = useMemo(() => {
    if (!inspectTarget?.upgradeInput || souls.length === 0) return null;
    if (lazyBucketsRef.current?.souls !== souls) {
      lazyBucketsRef.current = { souls, buckets: buildSoulBuckets(souls) };
    }
    return diagnoseLoadoutUpgrade(inspectTarget.upgradeInput, lazyBucketsRef.current.buckets, 12);
  }, [inspectTarget, souls]);

  const patchSpeedModes = useCallback((patch: Partial<SpeedSolveModes>): void => {
    setSpeedModes((prev) => ({ ...prev, ...patch }));
  }, []);

  const setMatrixOptions = useCallback((next: PveMatrixOptions): void => {
    setMatrixOptionsRaw(next);
    setAssistOptions((prev) =>
      prev.validInnateOnly === next.validInnateOnly
        ? prev
        : { ...prev, validInnateOnly: next.validInnateOnly },
    );
  }, []);

  const openInspect = useCallback((target: InspectLoadoutTarget): void => {
    setInspectTarget(target);
  }, []);

  const closeInspect = useCallback((): void => {
    setInspectTarget(null);
  }, []);

  return {
    activeTab,
    setActiveTab,
    report: runner.report,
    cacheChecked: runner.cacheChecked,
    fromCache: runner.fromCache,
    isStale,
    busy: runner.busy,
    progress: runner.progress,
    error: runner.error,
    startAnalysis: runner.startAnalysis,
    cancelAnalysis: runner.cancelAnalysis,
    speedModes,
    patchSpeedModes,
    matrixOptions,
    setMatrixOptions,
    upgradeFilterOpen,
    setUpgradeFilterOpen,
    inspectTarget,
    inspectAdvice,
    openInspect,
    closeInspect,
    shareOpen,
    setShareOpen,
  };
}

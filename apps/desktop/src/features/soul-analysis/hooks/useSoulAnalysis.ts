/** @file 「御魂分析」统一状态编排 Hook：进页 0ms 异步读缓存、切号首帧同步隔离抽屉与按需诊断。 */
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

/** 与当前账号有效作用域绑定的详情抽屉与弹窗状态，杜绝切号首帧旧抽屉残影与跨账号串桶诊断。 */
interface ScopedAnalysisUiState {
  /** 绑定的账号有效作用域标识。 */
  readonly scope: string;
  /** 当前查看的配装详情抽屉目标。 */
  readonly inspectTarget: InspectLoadoutTarget | null;
  /** 一键提升筛选弹框开关。 */
  readonly upgradeFilterOpen: boolean;
  /** 分享图片导出弹框开关。 */
  readonly shareOpen: boolean;
}

/**
 * 创建指定账号作用域下的初始空白弹框状态。
 * @param scope 账号有效作用域标识。
 * @returns 空白弹框状态。
 */
function createEmptyUiState(scope: string): ScopedAnalysisUiState {
  return { scope, inspectTarget: null, upgradeFilterOpen: false, shareOpen: false };
}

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

  const identity = useMemo(() => resolveAnalysisIdentity(snapshot), [snapshot]);
  const hasSoulsError = Boolean(snapshot?.errors?.souls);
  const souls = useMemo(
    () => (!hasSoulsError && Array.isArray(snapshot?.souls) ? snapshot.souls : []),
    [snapshot, hasSoulsError],
  );
  const hasSouls = Boolean(snapshot && !hasSoulsError && souls.length > 0);
  const uiScope = hasSouls ? `active:${identity.accountKey}` : `empty:${identity.accountKey}`;
  const [uiState, setUiState] = useState<ScopedAnalysisUiState>(() => createEmptyUiState(uiScope));

  const uiMatched = uiState.scope === uiScope;
  const inspectTarget = uiMatched ? uiState.inspectTarget : null;
  const upgradeFilterOpen = uiMatched ? uiState.upgradeFilterOpen : false;
  const shareOpen = uiMatched ? uiState.shareOpen : false;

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
    setUiState(createEmptyUiState(uiScope));
  }, [uiScope]);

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

  /** 仅在当前账号用户点击卡片打开详情抽屉时才惰性构建并复用分桶，切号首帧同步短路 0ms 计算。 */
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

  const openInspect = useCallback(
    (target: InspectLoadoutTarget): void => {
      setUiState((prev) => ({
        ...(prev.scope === uiScope ? prev : createEmptyUiState(uiScope)),
        inspectTarget: target,
      }));
    },
    [uiScope],
  );

  const closeInspect = useCallback((): void => {
    setUiState((prev) =>
      prev.scope === uiScope ? { ...prev, inspectTarget: null } : createEmptyUiState(uiScope),
    );
  }, [uiScope]);

  const setUpgradeFilterOpen = useCallback(
    (open: boolean): void => {
      setUiState((prev) => ({
        ...(prev.scope === uiScope ? prev : createEmptyUiState(uiScope)),
        upgradeFilterOpen: open,
      }));
    },
    [uiScope],
  );

  const setShareOpen = useCallback(
    (open: boolean): void => {
      setUiState((prev) => ({
        ...(prev.scope === uiScope ? prev : createEmptyUiState(uiScope)),
        shareOpen: open,
      }));
    },
    [uiScope],
  );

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

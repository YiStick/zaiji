/** @file 封装全板块御魂分析的异步缓存读取、手动触发 Worker 计算、取消与切号零帧闪现状态管理。 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { SoulRecord } from '../../../shared/types/account-types';
import type { PveAssistOptions, PveMatrixOptions } from '../model/pve-types';
import type { SpeedSolveModes } from '../model/speed-types';
import type { FullAnalysisRunnerController } from '../services/analysis-runner';
import { createFullAnalysisRunner } from '../services/analysis-runner';
import type {
  FullAnalysisProgress,
  FullSoulAnalysisSnapshot,
} from '../services/full-analysis-types';

/** 异步缓存与 Worker 调度 Hook 入参。 */
export interface UseFullAnalysisRunnerParams {
  /** 当前账号是否存在可分析的有效御魂列表。 */
  readonly hasSouls: boolean;
  /** 稳定账号缓存键与快照采集时间戳。 */
  readonly accountKey: string;
  readonly capturedAt: string;
  /** 当前快照有效御魂数组及三板块求解口径。 */
  readonly souls: SoulRecord[];
  readonly speedModes: SpeedSolveModes;
  readonly matrixOptions: PveMatrixOptions;
  readonly assistOptions: PveAssistOptions;
  /** 从缓存恢复口径配置时的同步回调。 */
  readonly onRestoreOptions: (cached: FullSoulAnalysisSnapshot) => void;
  /** 账号切换时重置外部弹框状态。 */
  readonly onAccountReset: () => void;
}

/** 异步缓存与 Worker 调度 Hook 返回值。 */
export interface FullAnalysisRunnerState {
  /** 当前生效的全板块分析快照；未生成或切号首帧时为 `null`。 */
  readonly report: FullSoulAnalysisSnapshot | null;
  /** 是否已完成当前账号的初始缓存核验，以及当前报告是否恢复自本地缓存。 */
  readonly cacheChecked: boolean;
  readonly fromCache: boolean;
  /** 后台计算状态、实时进度与最近错误原因。 */
  readonly busy: boolean;
  readonly progress: FullAnalysisProgress | null;
  readonly error: string | null;
  /** 手动启动与取消后台全板块分析。 */
  readonly startAnalysis: () => void;
  readonly cancelAnalysis: () => void;
}

/** 按账号作用域隔离的内部运行态，确保切号首帧渲染即同步屏蔽旧账号报告。 */
interface ScopedRunnerState {
  readonly scope: string;
  readonly report: FullSoulAnalysisSnapshot | null;
  readonly cacheChecked: boolean;
  readonly fromCache: boolean;
  readonly busy: boolean;
  readonly progress: FullAnalysisProgress | null;
  readonly error: string | null;
}

/**
 * 构造给定作用域下的空白初始状态。
 * @param scope 当前账号有效作用域标识。
 * @param cacheChecked 初始缓存检查完成标记。
 * @returns 空白运行态快照。
 */
function emptyState(scope: string, cacheChecked: boolean): ScopedRunnerState {
  return {
    scope,
    report: null,
    cacheChecked,
    fromCache: false,
    busy: false,
    progress: null,
    error: null,
  };
}

/** 后台 Worker 启动时的初始进度快照。 */
const INITIAL_PROGRESS: FullAnalysisProgress = {
  phase: 'indexing',
  completed: 0,
  total: 1,
  percent: 0,
  stageTitle: '准备御魂索引',
  currentLabel: '正在启动后台分析线程…',
};

/**
 * 管理单账号全板块御魂分析的缓存加载、手动 Worker 执行与取消中止。
 * @param params 账号身份、御魂库存、求解口径与外部重置回调。
 * @returns 按当前账号作用域严格隔离的分析运行态与控制动作。
 */
export function useFullAnalysisRunner(
  params: UseFullAnalysisRunnerParams,
): FullAnalysisRunnerState {
  const { hasSouls, accountKey, capturedAt, souls, speedModes, matrixOptions, assistOptions } =
    params;
  const scope = hasSouls ? `active:${accountKey}` : `empty:${accountKey}`;
  const [state, setState] = useState<ScopedRunnerState>(() => emptyState(scope, !hasSouls));
  const runnerRef = useRef<FullAnalysisRunnerController | null>(null);
  const revRef = useRef(0);
  const cbRef = useRef({ restore: params.onRestoreOptions, reset: params.onAccountReset });
  cbRef.current = { restore: params.onRestoreOptions, reset: params.onAccountReset };

  const getRunner = useCallback((): FullAnalysisRunnerController => {
    if (!runnerRef.current) runnerRef.current = createFullAnalysisRunner();
    return runnerRef.current;
  }, []);

  useEffect(
    () => () => {
      revRef.current += 1;
      runnerRef.current?.dispose();
      runnerRef.current = null;
    },
    [],
  );

  useEffect(() => {
    const rev = ++revRef.current;
    runnerRef.current?.cancel();
    setState(emptyState(scope, !hasSouls));
    cbRef.current.reset();
    if (!hasSouls) return;
    const markChecked = () =>
      setState((p) => (p.scope === scope ? { ...p, cacheChecked: true } : p));
    void getRunner()
      .loadCached(accountKey)
      .then((cached) => {
        if (rev !== revRef.current) return;
        if (cached && cached.accountKey === accountKey) {
          setState({ ...emptyState(scope, true), report: cached, fromCache: true });
          cbRef.current.restore(cached);
          return;
        }
        markChecked();
      })
      .catch(() => {
        if (rev === revRef.current) markChecked();
      });
  }, [accountKey, hasSouls, scope, getRunner]);

  const startAnalysis = useCallback((): void => {
    if (!hasSouls) return;
    const rev = ++revRef.current;
    setState((p) => ({
      scope,
      report: p.scope === scope && p.report?.accountKey === accountKey ? p.report : null,
      cacheChecked: true,
      fromCache: p.scope === scope ? p.fromCache : false,
      busy: true,
      progress: INITIAL_PROGRESS,
      error: null,
    }));
    const patchCurrent = (patch: Partial<ScopedRunnerState>) =>
      setState((p) => (p.scope === scope ? { ...p, ...patch } : p));
    void getRunner()
      .run({
        accountKey,
        capturedAt,
        souls,
        speedModes,
        matrixOptions,
        assistOptions,
        onProgress: (progress) => {
          if (rev === revRef.current) patchCurrent({ progress });
        },
      })
      .then((outcome) => {
        if (rev !== revRef.current) return;
        if (!outcome || outcome.snapshot.accountKey !== accountKey) {
          patchCurrent({ cacheChecked: true, busy: false, progress: null });
          return;
        }
        setState({ ...emptyState(scope, true), report: outcome.snapshot });
      })
      .catch((failure: unknown) => {
        if (rev !== revRef.current) return;
        const error = failure instanceof Error ? failure.message : String(failure);
        patchCurrent({ cacheChecked: true, busy: false, progress: null, error });
      });
  }, [
    hasSouls,
    accountKey,
    scope,
    capturedAt,
    souls,
    speedModes,
    matrixOptions,
    assistOptions,
    getRunner,
  ]);

  const cancelAnalysis = useCallback((): void => {
    revRef.current += 1;
    runnerRef.current?.cancel();
    setState((p) =>
      p.scope === scope ? { ...p, cacheChecked: true, busy: false, progress: null } : p,
    );
  }, [scope]);

  const matched = state.scope === scope;
  return {
    report: matched && state.report?.accountKey === accountKey ? state.report : null,
    cacheChecked: matched ? state.cacheChecked : !hasSouls,
    fromCache: matched ? state.fromCache : false,
    busy: matched ? state.busy : false,
    progress: matched ? state.progress : null,
    error: matched ? state.error : null,
    startAnalysis,
    cancelAnalysis,
  };
}

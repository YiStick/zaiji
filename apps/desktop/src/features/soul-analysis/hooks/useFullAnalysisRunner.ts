/** @file 封装全板块御魂分析的异步缓存读取、手动触发 Worker 计算与取消状态管理。 */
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
  readonly hasSouls: boolean;
  readonly accountKey: string;
  readonly capturedAt: string;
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
  readonly report: FullSoulAnalysisSnapshot | null;
  readonly cacheChecked: boolean;
  readonly fromCache: boolean;
  readonly busy: boolean;
  readonly progress: FullAnalysisProgress | null;
  readonly error: string | null;
  readonly startAnalysis: () => void;
  readonly cancelAnalysis: () => void;
}

/** 管理单账号全板块御魂分析的缓存加载、手动 Worker 执行与取消中止。 */
export function useFullAnalysisRunner(
  params: UseFullAnalysisRunnerParams,
): FullAnalysisRunnerState {
  const { hasSouls, accountKey, capturedAt, souls, speedModes, matrixOptions, assistOptions } =
    params;
  const { onRestoreOptions, onAccountReset } = params;
  const [report, setReport] = useState<FullSoulAnalysisSnapshot | null>(null);
  const [cacheChecked, setCacheChecked] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<FullAnalysisProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  const runnerRef = useRef<FullAnalysisRunnerController | null>(null);
  const revRef = useRef(0);

  const getRunner = useCallback((): FullAnalysisRunnerController => {
    if (!runnerRef.current) runnerRef.current = createFullAnalysisRunner();
    return runnerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      revRef.current += 1;
      runnerRef.current?.dispose();
      runnerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const rev = ++revRef.current;
    runnerRef.current?.cancel();
    setBusy(false);
    setProgress(null);
    setError(null);
    onAccountReset();

    if (!hasSouls) {
      setReport(null);
      setFromCache(false);
      setCacheChecked(true);
      return;
    }

    setCacheChecked(false);
    void getRunner()
      .loadCached(accountKey)
      .then((cached) => {
        if (rev !== revRef.current) return;
        if (cached) {
          setReport(cached);
          onRestoreOptions(cached);
          setFromCache(true);
        } else {
          setReport(null);
          setFromCache(false);
        }
        setCacheChecked(true);
      })
      .catch(() => {
        if (rev !== revRef.current) return;
        setReport(null);
        setFromCache(false);
        setCacheChecked(true);
      });
  }, [accountKey, hasSouls, getRunner, onRestoreOptions, onAccountReset]);

  const startAnalysis = useCallback((): void => {
    if (!hasSouls) return;
    const rev = ++revRef.current;
    setError(null);
    setBusy(true);
    setProgress({
      phase: 'indexing',
      completed: 0,
      total: 1,
      percent: 0,
      stageTitle: '准备御魂索引',
      currentLabel: '正在启动后台分析线程…',
    });

    void getRunner()
      .run({
        accountKey,
        capturedAt,
        souls,
        speedModes,
        matrixOptions,
        assistOptions,
        onProgress: (nextProgress) => {
          if (rev !== revRef.current) return;
          setProgress(nextProgress);
        },
      })
      .then((outcome) => {
        if (rev !== revRef.current) return;
        setBusy(false);
        setProgress(null);
        if (!outcome) return;
        setReport(outcome.snapshot);
        setFromCache(false);
        setCacheChecked(true);
      })
      .catch((failure: unknown) => {
        if (rev !== revRef.current) return;
        const message = failure instanceof Error ? failure.message : String(failure);
        setBusy(false);
        setProgress(null);
        setError(message);
      });
  }, [
    hasSouls,
    accountKey,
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
    setBusy(false);
    setProgress(null);
  }, []);

  return {
    report,
    cacheChecked,
    fromCache,
    busy,
    progress,
    error,
    startAnalysis,
    cancelAnalysis,
  };
}

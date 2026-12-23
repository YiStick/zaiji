/** @file 封装「御魂分析」全板块 Web Worker 调度、取消中止、同步回退与统一 IndexedDB 缓存读写。 */
import {
  forwardWorkerLogEnvelope,
  getClientCategoryLogger,
} from '../../../shared/logging/client-logger';
import { readFullAnalysisCache, writeFullAnalysisCache } from './full-analysis-cache';
import { executeFullAnalysisPipeline } from './full-analysis-pipeline';
import type {
  FullAnalysisRunOutcome,
  FullAnalysisRunRequest,
  FullAnalysisWorkerRequest,
  FullAnalysisWorkerResponse,
  FullSoulAnalysisSnapshot,
} from './full-analysis-types';

/** 全板块分析调度器对外接口。 */
export interface FullAnalysisRunnerController {
  /** 按账号标识异步读取上次缓存结果（0ms 主线程计算）。 */
  readonly loadCached: (accountKey: string) => Promise<FullSoulAnalysisSnapshot | null>;
  /** 启动一轮全板块后台分析并在完成后自动覆盖写入缓存。 */
  readonly run: (req: FullAnalysisRunRequest) => Promise<FullAnalysisRunOutcome | null>;
  /** 立即中止正在执行的后台线程并安全结算。 */
  readonly cancel: () => void;
  /** 组件卸载时释放底层 Worker 资源。 */
  readonly dispose: () => void;
}

/**
 * 创建全板块御魂分析调度器，优先使用独立 Web Worker，缺失 Worker 环境时自动同步回退。
 * @param createWorker 可选自定义 Worker 工厂（便于单测注入模拟 Worker）。
 * @returns 调度器实例。
 */
export function createFullAnalysisRunner(
  createWorker?: () => Worker,
): FullAnalysisRunnerController {
  let activeWorker: Worker | null = null;
  let activeJobId = 0;
  let activeResolve: ((outcome: FullAnalysisRunOutcome | null) => void) | null = null;

  /** 立即终止当前 Worker 并以取消态结算未决 Promise。 */
  function cancel(): void {
    activeJobId += 1;
    if (activeWorker) {
      activeWorker.terminate();
      activeWorker = null;
    }
    if (activeResolve) {
      const done = activeResolve;
      activeResolve = null;
      done(null);
    }
  }

  /** 按角色标识异步读取上次保存的完整分析报告。 */
  async function loadCached(accountKey: string): Promise<FullSoulAnalysisSnapshot | null> {
    return readFullAnalysisCache(accountKey);
  }

  /** 无 Worker 或构造失败时执行同步回退并写入缓存。 */
  async function runFallback(
    req: FullAnalysisRunRequest,
    jobId: number,
  ): Promise<FullAnalysisRunOutcome | null> {
    const snapshot = executeFullAnalysisPipeline(
      req,
      () => jobId !== activeJobId,
      (progress) => req.onProgress?.(progress),
    );
    if (!snapshot || jobId !== activeJobId) return null;
    const persisted = await writeFullAnalysisCache(snapshot);
    return { snapshot, persisted };
  }

  /** 启动新一轮全板块分析：取消旧任务、派发至 Worker 并持久化结果。 */
  async function run(req: FullAnalysisRunRequest): Promise<FullAnalysisRunOutcome | null> {
    cancel();
    const jobId = activeJobId;

    const canUseWorker = typeof createWorker === 'function' || typeof Worker !== 'undefined';
    if (!canUseWorker) {
      return runFallback(req, jobId);
    }

    return new Promise<FullAnalysisRunOutcome | null>((resolve, reject) => {
      activeResolve = resolve;
      let worker: Worker;
      try {
        worker = createWorker
          ? createWorker()
          : new Worker(new URL('../workers/full-analysis.worker.ts', import.meta.url), {
              type: 'module',
            });
      } catch (error) {
        getClientCategoryLogger('calc').warn('御魂分析 Worker 启动失败，回退至主线程同步计算', {
          context: { reason: error instanceof Error ? error.message : String(error) },
        });
        activeResolve = null;
        void runFallback(req, jobId).then(resolve, reject);
        return;
      }

      activeWorker = worker;
      worker.onmessage = (event: MessageEvent<unknown>) => {
        if (forwardWorkerLogEnvelope(event.data)) return;
        if (jobId !== activeJobId || activeWorker !== worker) return;
        const msg = event.data as FullAnalysisWorkerResponse;
        if (msg.jobId !== jobId) return;
        if (msg.type === 'progress') {
          req.onProgress?.(msg.progress);
          return;
        }
        worker.terminate();
        activeWorker = null;
        if (msg.type === 'cancelled') {
          activeResolve = null;
          resolve(null);
          return;
        }
        if (msg.type === 'error') {
          activeResolve = null;
          reject(new Error(msg.message));
          return;
        }
        void writeFullAnalysisCache(msg.snapshot).then(
          (persisted) => {
            if (jobId !== activeJobId) return;
            activeResolve = null;
            resolve({ snapshot: msg.snapshot, persisted });
          },
          (error: unknown) => {
            if (jobId !== activeJobId) return;
            activeResolve = null;
            reject(error instanceof Error ? error : new Error(String(error)));
          },
        );
      };

      worker.onerror = (event) => {
        if (jobId !== activeJobId || activeWorker !== worker) return;
        getClientCategoryLogger('calc').error('御魂分析后台线程触发异常事件', {
          context: { jobId, reason: event?.message || 'worker_error' },
        });
        worker.terminate();
        activeWorker = null;
        activeResolve = null;
        reject(new Error('御魂分析后台线程执行异常，请重试'));
      };

      const payload: FullAnalysisWorkerRequest = {
        type: 'run',
        jobId,
        accountKey: req.accountKey,
        capturedAt: req.capturedAt,
        souls: req.souls,
        speedModes: req.speedModes,
        matrixOptions: req.matrixOptions,
        assistOptions: req.assistOptions,
      };
      try {
        worker.postMessage(payload);
      } catch (error) {
        worker.terminate();
        activeWorker = null;
        activeResolve = null;
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  return { loadCached, run, cancel, dispose: cancel };
}

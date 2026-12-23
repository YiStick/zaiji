/** @file 在独立 Web Worker 线程中顺序求解御魂分析全板块（一速、PVE、雷达与胚子聚合）。 */
import { createLogger, createWorkerTransport } from '@zaiji/logger';
import { executeFullAnalysisPipeline } from '../services/full-analysis-pipeline';
import type {
  FullAnalysisWorkerRequest,
  FullAnalysisWorkerResponse,
} from '../services/full-analysis-types';

/** Worker 线程结构化日志器，经由 postMessage 透明转发至主线程日志管线。 */
const workerLogger = createLogger({
  minLevel: 'INFO',
  transports: [createWorkerTransport((envelope) => self.postMessage(envelope))],
}).category('calc');

/** 记录已收到取消指令的任务编号集合。 */
const cancelledJobs = new Set<number>();

/** 向主线程发送强类型事件。@param msg 响应消息。 */
function emit(msg: FullAnalysisWorkerResponse): void {
  self.postMessage(msg);
}

/** 监听主线程启动/取消指令并执行完整流水线。 */
self.onmessage = (event: MessageEvent<FullAnalysisWorkerRequest>) => {
  const data = event.data;
  if (data.type === 'cancel') {
    cancelledJobs.add(data.jobId);
    return;
  }

  const { jobId } = data;
  const startedAt = performance.now();
  try {
    const snapshot = executeFullAnalysisPipeline(
      {
        accountKey: data.accountKey,
        capturedAt: data.capturedAt,
        souls: data.souls,
        speedModes: data.speedModes,
        matrixOptions: data.matrixOptions,
        assistOptions: data.assistOptions,
      },
      () => cancelledJobs.has(jobId),
      (progress) => emit({ type: 'progress', jobId, progress }),
    );
    if (!snapshot || cancelledJobs.has(jobId)) {
      workerLogger.info('御魂全量分析任务已取消', { context: { jobId } });
      emit({ type: 'cancelled', jobId });
      return;
    }
    workerLogger.info('御魂全量分析任务完成', {
      context: {
        jobId,
        soulsCount: data.souls.length,
        durationMs: Math.round(performance.now() - startedAt),
      },
    });
    emit({ type: 'complete', jobId, snapshot });
  } catch (error) {
    const message = error instanceof Error ? error.message : '御魂分析后台计算发生未知异常';
    workerLogger.captureError(error, '御魂全量分析后台计算异常', {
      jobId,
      soulsCount: Array.isArray(data.souls) ? data.souls.length : 0,
    });
    emit({ type: 'error', jobId, message });
  } finally {
    cancelledJobs.delete(jobId);
  }
};

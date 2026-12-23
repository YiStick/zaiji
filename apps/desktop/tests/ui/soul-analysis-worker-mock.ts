/** @file 御魂分析页面测试用挂起 Worker 模拟构造器，用于验证进度弹框与取消保缓存。 */
import type {
  FullAnalysisWorkerRequest,
  FullAnalysisWorkerResponse,
} from '../../src/features/soul-analysis/services/full-analysis-types';

/** 构造在 `postMessage` 后停留在 42% 进度的模拟 Worker。 */
export function createPendingWorkerClass(terminateSpy: () => void) {
  return class PendingMockWorker {
    onmessage: ((event: MessageEvent<FullAnalysisWorkerResponse>) => void) | null = null;
    onerror: (() => void) | null = null;
    postMessage(payload: FullAnalysisWorkerRequest): void {
      if (payload.type !== 'run') return;
      this.onmessage?.({
        data: {
          type: 'progress',
          jobId: payload.jobId,
          progress: {
            phase: 'matrix',
            completed: 42,
            total: 100,
            percent: 42,
            stageTitle: 'PVE 输出矩阵',
            currentLabel: '正在求解 狂骨 × 荒骷髅',
          },
        },
      } as MessageEvent<FullAnalysisWorkerResponse>);
    }
    terminate(): void {
      terminateSpy();
    }
  };
}

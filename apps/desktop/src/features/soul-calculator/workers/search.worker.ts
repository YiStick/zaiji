/** @file 在独立线程执行单人精算或整队联合配装，避免阻塞主界面。 */
import { createLogger, createWorkerTransport } from '@zaiji/logger';
import { searchSouls } from '../model/search';
import { searchTeamSouls } from '../model/team-search';
import type { SearchWorkerRequest, SearchWorkerResponse } from '../model/worker-protocol';

/** Worker 线程结构化日志器，经由 postMessage 透明转发至主线程日志管线。 */
const workerLogger = createLogger({
  minLevel: 'INFO',
  transports: [createWorkerTransport((envelope) => self.postMessage(envelope))],
}).category('calc');

/** 向主线程发送强类型消息。@param message 进度或结果消息。 */
function reply(message: SearchWorkerResponse): void {
  self.postMessage(message);
}

/** 处理单人搜索或整队联合搜索；线程终止由调用方负责。 */
self.onmessage = (event: MessageEvent<SearchWorkerRequest>) => {
  const payload = event.data;
  const startedAt = performance.now();
  try {
    if (payload.type === 'team-search') {
      const outcome = searchTeamSouls(payload.souls, payload.request, (progress) => {
        reply({ type: 'team-progress', progress });
      });
      workerLogger.info('御魂整队配装计算完成', {
        context: {
          soulsCount: payload.souls.length,
          memberCount: payload.request.members.length,
          usedResidualExpansion: outcome.usedResidualExpansion,
          durationMs: Math.round(performance.now() - startedAt),
        },
      });
      reply({ type: 'team-result', outcome });
      return;
    }
    const outcome = searchSouls(payload.souls, payload.options, (visited, checked) => {
      reply({ type: 'progress', visited, checked });
    });
    workerLogger.info('御魂单人配装计算完成', {
      context: {
        soulsCount: payload.souls.length,
        resultsCount: outcome.results?.length ?? (outcome.result ? 1 : 0),
        durationMs: Math.round(performance.now() - startedAt),
      },
    });
    reply({ type: 'result', outcome });
  } catch (error) {
    workerLogger.captureError(error, '御魂配装 Worker 执行异常', {
      mode: payload.type === 'team-search' ? 'team' : 'single',
      soulsCount: Array.isArray(payload.souls) ? payload.souls.length : 0,
    });
    throw error;
  }
};

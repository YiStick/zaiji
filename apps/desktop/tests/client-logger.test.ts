/** @file 验证客户端日志器对 Web Worker 日志信封的识别与转发行为。 */
import { createLogger, createWorkerTransport } from '@zaiji/logger';
import { describe, expect, it, vi } from 'vitest';
import { clientLogger, forwardWorkerLogEnvelope } from '../src/shared/logging/client-logger';

describe('forwardWorkerLogEnvelope', () => {
  it('忽略非 Worker 日志信封的普通消息', () => {
    const spy = vi.spyOn(clientLogger, 'log');
    expect(forwardWorkerLogEnvelope(null)).toBe(false);
    expect(forwardWorkerLogEnvelope({ type: 'progress', visited: 10 })).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('识别 Worker 日志信封并转发至主线程客户端日志器', () => {
    const envelopes: unknown[] = [];
    const workerLogger = createLogger({
      minLevel: 'INFO',
      transports: [createWorkerTransport((envelope) => envelopes.push(envelope))],
    }).category('calc');

    workerLogger.info('后台配装完成', { context: { resultsCount: 5 } });
    expect(envelopes).toHaveLength(1);

    const spy = vi.spyOn(clientLogger, 'log').mockImplementation(() => null);
    try {
      expect(forwardWorkerLogEnvelope(envelopes[0])).toBe(true);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(spy).toHaveBeenCalledWith('INFO', 'calc', '后台配装完成', {
        context: { resultsCount: 5 },
      });
    } finally {
      spy.mockRestore();
    }
  });
});

/** @file 补齐 @zaiji/logger 日志器与四类传输通道全分支回归测试。 */
import { describe, expect, it, vi } from "vitest";
import {
  LogRingBuffer,
  WORKER_LOG_MESSAGE_TYPE,
  createConsoleTransport,
  createLogger,
  createMemoryTransport,
  createTauriBatchTransport,
  createWorkerTransport,
  isWorkerLogEnvelope,
  type LogRecord,
} from "../src/index.ts";

describe("@zaiji/logger 日志器与四类传输通道全分支", () => {
  it("覆盖默认时钟、分级缓存、异常通道隔离、Console/Memory/Worker/TauriBatch 全部路径", async () => {
    const ring = new LogRingBuffer(2);
    ring.push({
      timestamp: "t1",
      level: "INFO",
      category: "ui",
      message: "m1",
    });
    ring.push({
      timestamp: "t2",
      level: "INFO",
      category: "ui",
      message: "m2",
    });
    ring.push({
      timestamp: "t3",
      level: "WARN",
      category: "ui",
      message: "m3",
    });
    expect(ring.size).toBe(2);
    expect(ring.snapshot().map((x) => x.message)).toEqual(["m2", "m3"]);
    ring.clear();
    expect(ring.size).toBe(0);

    const sink = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const consoleTp = createConsoleTransport(sink);
    const memTp = createMemoryTransport(2);
    const posted: unknown[] = [];
    const workerTp = createWorkerTransport((env) => posted.push(env));
    const brokenTp = {
      name: "broken",
      write(): void {
        throw new Error("sink broken");
      },
    };

    const defaultLogger = createLogger();
    expect(defaultLogger.getMinLevel()).toBe("INFO");
    defaultLogger.setMinLevel("DEBUG");

    const logger = createLogger({
      minLevel: "DEBUG",
      transports: [consoleTp, memTp, workerTp, brokenTp],
    });
    const uiLog = logger.category("ui");
    expect(logger.category("ui")).toBe(uiLog);

    uiLog.debug("调试无上下文");
    uiLog.debug("调试带上下文", { context: { k: 1 } });
    uiLog.info("信息无上下文");
    uiLog.info("信息带上下文", {
      code: "I_OK",
      retryable: false,
      context: { k: 2 },
    });
    uiLog.warn("警告无上下文");
    uiLog.warn("警告带上下文", { context: { k: 3 } });
    uiLog.error("错误带轨迹");
    logger.log("ERROR", "calc", "独立无轨迹错误");
    const capturedPlain = uiLog.captureError("裸字符串失败");
    expect(capturedPlain.level).toBe("ERROR");
    expect(logger.breadcrumbs().length).toBeGreaterThan(0);

    consoleTp.write({
      timestamp: "t",
      level: "ERROR",
      category: "ui",
      message: "纯错误无载荷",
    });
    expect(sink.debug).toHaveBeenCalledTimes(2);
    expect(sink.info).toHaveBeenCalledTimes(2);
    expect(sink.warn).toHaveBeenCalledTimes(2);
    expect(sink.error).toHaveBeenCalled();

    expect(memTp.records()).toHaveLength(2);
    memTp.clear();
    expect(memTp.records()).toHaveLength(0);

    expect(isWorkerLogEnvelope(null)).toBe(false);
    expect(isWorkerLogEnvelope([])).toBe(false);
    expect(isWorkerLogEnvelope({ type: "other" })).toBe(false);
    expect(
      isWorkerLogEnvelope({ type: WORKER_LOG_MESSAGE_TYPE, record: null }),
    ).toBe(false);
    expect(isWorkerLogEnvelope(posted[0])).toBe(true);

    vi.useFakeTimers();
    let failNext = true;
    const batches: Array<readonly LogRecord[]> = [];
    const batchTp = createTauriBatchTransport({
      batchSize: 3,
      flushIntervalMs: 60,
      maxQueueSize: 3,
      async sendBatch(entries) {
        if (failNext) {
          failNext = false;
          throw new Error("ipc busy");
        }
        batches.push(entries);
      },
    });

    await batchTp.flush?.();
    const mkRec = (msg: string): LogRecord => ({
      timestamp: "t",
      level: "INFO",
      category: "ui",
      message: msg,
    });
    batchTp.write(mkRec("a"));
    batchTp.write(mkRec("b"));
    await vi.advanceTimersByTimeAsync(70);
    batchTp.write(mkRec("c"));
    batchTp.write(mkRec("d"));
    await batchTp.flush?.();
    expect(batches.flat().length).toBeGreaterThan(0);
    await logger.flush();
    vi.useRealTimers();
  });
});

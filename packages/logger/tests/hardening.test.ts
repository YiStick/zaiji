/** @file 核验日志脱敏器、Worker 信封守卫、微任务刷盘竞态与指数退避熔断分支。 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTauriBatchTransport,
  isWorkerLogEnvelope,
  redactLogContext,
  redactMessageText,
  WORKER_LOG_MESSAGE_TYPE,
  type LogRecord,
} from "../src/index.ts";

function errRec(message: string): LogRecord {
  return {
    timestamp: "2026-01-01T00:00:00Z",
    level: "ERROR",
    category: "ui",
    message,
  };
}

describe("@zaiji/logger 加固分支核验", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("脱敏 Bearer 凭据、JSON 引号凭据，安全处理无效 Date 并保留共享引用", () => {
    expect(redactMessageText("Authorization: Bearer eyJhbGciOi.abc_123")).toBe(
      "Authorization: Bearer [REDACTED]",
    );
    expect(redactMessageText('{"token": "secret123"}')).toContain("[REDACTED]");

    const shared = { tag: "ok" };
    const ctx = redactLogContext({
      a: shared,
      b: shared,
      when: new Date("2026-01-01T00:00:00.000Z"),
      badDate: new Date("invalid"),
      re: /abc/i,
      err: new Error("fail Bearer xyz123"),
      map: new Map([["k", 1]]),
      set: new Set([1, 2]),
    });
    expect(ctx?.a).toEqual({ tag: "ok" });
    expect(ctx?.b).toEqual({ tag: "ok" });
    expect(ctx?.when).toBe("2026-01-01T00:00:00.000Z");
    expect(ctx?.badDate).toBe("[Invalid Date]");
    expect(ctx?.re).toBe("/abc/i");
    expect(ctx?.err).toEqual({
      name: "Error",
      message: "fail Bearer [REDACTED]",
    });
    expect(ctx?.map).toBe("[Map(size=1)]");
    expect(ctx?.set).toBe("[Set(size=2)]");
  });

  it("Worker 信封守卫拒绝非法 level、category 或非字符串 message", () => {
    expect(
      isWorkerLogEnvelope({
        type: WORKER_LOG_MESSAGE_TYPE,
        record: { level: "FATAL", category: "calc", message: "x" },
      }),
    ).toBe(false);
    expect(
      isWorkerLogEnvelope({
        type: WORKER_LOG_MESSAGE_TYPE,
        record: { level: "INFO", category: "unknown", message: "x" },
      }),
    ).toBe(false);
    expect(
      isWorkerLogEnvelope({
        type: WORKER_LOG_MESSAGE_TYPE,
        record: { level: "INFO", category: "calc", message: 123 },
      }),
    ).toBe(false);
  });

  it("消除微任务窗口竞态：前一轮刷盘退出循环的每一微任务窗口写入 ERROR 均自动送达且不滞留", async () => {
    for (const ticks of [0, 1, 2, 3, 4]) {
      const received: string[][] = [];
      let releaseFirst!: () => void;
      let calls = 0;
      const transport = createTauriBatchTransport({
        sendBatch: async (entries) => {
          calls += 1;
          received.push(entries.map((e) => e.message));
          if (calls === 1) {
            await new Promise<void>((resolve) => {
              releaseFirst = resolve;
            });
          }
        },
        batchSize: 10,
        flushIntervalMs: 500,
      });

      transport.write(errRec("err-1"));
      const first = transport.flush?.();
      releaseFirst();
      for (let i = 0; i < ticks; i += 1) await Promise.resolve();
      // 不再调用第二次 flush()，验证仅靠 write(ERROR) 自身即可触发落盘不滞留。
      transport.write(errRec("err-2"));
      await first;
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(received.flat()).toEqual(["err-1", "err-2"]);
      transport.dispose?.();
    }
  });

  it("持续发送失败按指数退避有界熔断（常规 INFO 写入不重置退避），dispose 立即停止重试", async () => {
    vi.useFakeTimers();
    const sendBatch = vi.fn(async () => {
      throw new Error("disk full");
    });
    const transport = createTauriBatchTransport({
      sendBatch,
      batchSize: 10,
      flushIntervalMs: 100,
      maxConsecutiveFailures: 3,
    });

    transport.write(errRec("boom"));
    await transport.flush?.();
    expect(sendBatch).toHaveBeenCalledTimes(1);

    // 退避窗口内持续写入普通 INFO 日志不得重置退避或阻止熔断。
    transport.write({
      timestamp: "2026-01-01T00:00:01Z",
      level: "INFO",
      category: "ui",
      message: "ambient-info",
    });
    await vi.advanceTimersByTimeAsync(110);
    expect(sendBatch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(210);
    expect(sendBatch).toHaveBeenCalledTimes(3);
    // 跳入熔断后仅执行 1 次冷却到期自动探测（第 4 次），持续死盘时不再无限自旋轮询。
    await vi.advanceTimersByTimeAsync(5000);
    expect(sendBatch).toHaveBeenCalledTimes(4);

    // 熔断静默后新日志可重新激活一次尝试；dispose 后彻底停止。
    transport.write(errRec("wake-after-trip"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sendBatch).toHaveBeenCalledTimes(5);

    transport.dispose?.();
    transport.write(errRec("after-dispose"));
    await vi.advanceTimersByTimeAsync(5000);
    expect(sendBatch).toHaveBeenCalledTimes(5);
  });
});

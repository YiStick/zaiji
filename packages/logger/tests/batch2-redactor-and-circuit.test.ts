/** @file 批次 2 @zaiji/logger 回归单测：多段 Cookie/Basic/URL 凭据、空格用户名、TypedArray、退避防击穿与级别早退。 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  WORKER_LOG_MESSAGE_TYPE,
  createLogger,
  createTauriBatchTransport,
  isWorkerLogEnvelope,
  redactLogContext,
  redactMessageText,
  type LogRecord,
} from "../src/index.ts";

const BS = String.fromCharCode(92);

function makeRecord(level: LogRecord["level"], message: string): LogRecord {
  return {
    timestamp: "2026-01-01T00:00:00.000Z",
    level,
    category: "network",
    message,
  };
}

describe("@zaiji/logger 批次 2 深度脱敏与三态熔断回归", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("完整脱敏多段 Cookie、Basic/Token 头、URL 凭据与带空格跨平台用户名路径", () => {
    const cookieLine = "Cookie: theme=dark; session=s3cr3t; uid=42";
    expect(redactMessageText(cookieLine)).toBe("Cookie: [REDACTED]");
    expect(redactMessageText("Set-Cookie: sid=abc; HttpOnly")).toBe(
      "Set-Cookie: [REDACTED]",
    );
    expect(redactMessageText("Authorization: Basic dXNlcjpwYXNz")).toBe(
      "Authorization: Basic [REDACTED]",
    );
    expect(redactMessageText("Authorization: Token tk_999")).toBe(
      "Authorization: Token [REDACTED]",
    );
    expect(
      redactMessageText("连接 https://admin:myPass123@mirror.example.com/v1"),
    ).toBe("连接 https://[REDACTED]@mirror.example.com/v1");
    expect(redactMessageText("passwd=123 credential=xyz session=abc")).toBe(
      "passwd=[REDACTED] credential=[REDACTED] session=[REDACTED]",
    );

    const spacedWin = `路径 C:${BS}Users${BS}John Doe${BS}AppData${BS}Local${BS}Zaiji`;
    expect(redactMessageText(spacedWin)).toBe(
      `路径 C:${BS}Users${BS}[USER]${BS}AppData${BS}Local${BS}Zaiji`,
    );
    const twoPaths = `从 C:${BS}Users${BS}Admin 复制到 D:${BS}Games${BS}Onmyoji`;
    expect(redactMessageText(twoPaths)).toBe(
      `从 C:${BS}Users${BS}[USER] 复制到 D:${BS}Games${BS}Onmyoji`,
    );
    expect(
      redactMessageText("/Users/Jane Doe/Library/Application Support"),
    ).toBe("/Users/[USER]/Library/Application Support");
  });

  it("折叠 ArrayBuffer / TypedArray / DataView 并对超 50 键普通对象截断计数", () => {
    const bigObj: Record<string, unknown> = {};
    for (let i = 0; i < 55; i += 1) {
      bigObj[`k${i}`] = i;
    }
    const ctx = redactLogContext({
      rawBuf: new ArrayBuffer(32),
      bytes: new Uint8Array(128),
      view: new DataView(new ArrayBuffer(16)),
      bigObj,
    });
    expect(ctx?.rawBuf).toBe("[ArrayBuffer(byteLength=32)]");
    expect(ctx?.bytes).toBe("[Uint8Array(byteLength=128)]");
    expect(ctx?.view).toBe("[DataView(byteLength=16)]");
    const sanitizedBig = ctx?.bigObj as Record<string, unknown>;
    expect(sanitizedBig.__truncatedKeys).toBe(5);
    expect(Object.keys(sanitizedBig)).toHaveLength(51);
  });

  it("退避与熔断冷却期内满批或 ERROR 写入不击穿定时器，半开探测恢复后归零并在 dispose 时清空队列", async () => {
    vi.useFakeTimers();
    let shouldFail = true;
    const sent: number[] = [];
    const transport = createTauriBatchTransport({
      batchSize: 2,
      flushIntervalMs: 100,
      maxConsecutiveFailures: 2,
      circuitCooldownMs: 1_000,
      sendBatch: async (entries) => {
        sent.push(entries.length);
        if (shouldFail) throw new Error("io busy");
      },
    });

    transport.write(makeRecord("ERROR", "e1"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(1);

    // 处于 100ms 退避窗口内：连续写入超过 batchSize 与 ERROR 不得提前打穿退避。
    transport.write(makeRecord("INFO", "i1"));
    transport.write(makeRecord("INFO", "i2"));
    transport.write(makeRecord("ERROR", "e2"));
    await vi.advanceTimersByTimeAsync(50);
    expect(sent).toHaveLength(1);

    // 满 100ms 触发第 2 次尝试并失败 -> 进入 1000ms 熔断冷却。
    await vi.advanceTimersByTimeAsync(60);
    expect(sent).toHaveLength(2);

    // 冷却期未满（500ms < 1000ms）：写入 ERROR 亦仅入队不发起 IPC。
    await vi.advanceTimersByTimeAsync(500);
    transport.write(makeRecord("ERROR", "e3"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(2);

    // 冷却期满后首次写入触发单次 Half-Open 探测（仍失败 -> 再次冷却 1000ms）。
    await vi.advanceTimersByTimeAsync(600);
    transport.write(makeRecord("INFO", "probe-fail"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(3);
    transport.write(makeRecord("ERROR", "blocked-again"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(3);

    // 下个冷却窗口恢复后端可用 -> Half-Open 探测成功，恢复 Closed 态。
    shouldFail = false;
    await vi.advanceTimersByTimeAsync(1_100);
    transport.write(makeRecord("INFO", "probe-ok"));
    await vi.advanceTimersByTimeAsync(0);
    expect(sent).toHaveLength(4);

    transport.dispose?.();
    await expect(transport.flush?.()).resolves.toBeUndefined();
  });

  it("createLogger 对低于阈值的 DEBUG 日志早退跳过时钟/脱敏，支持 dispose()，且 Worker 守卫校验 timestamp", () => {
    const clock = vi.fn(() => "2026-01-01T00:00:00.000Z");
    const disposeOk = vi.fn();
    const logger = createLogger({
      minLevel: "INFO",
      now: clock,
      transports: [
        { name: "ok", write: vi.fn(), dispose: disposeOk },
        {
          name: "throwing-dispose",
          write: vi.fn(),
          dispose: () => {
            throw new Error("ignore");
          },
        },
      ],
    });

    logger.category("ui").debug("C:\\Users\\John Doe\\debug token=123");
    expect(clock).not.toHaveBeenCalled();

    logger.dispose();
    expect(disposeOk).toHaveBeenCalledOnce();

    expect(
      isWorkerLogEnvelope({
        type: WORKER_LOG_MESSAGE_TYPE,
        record: {
          timestamp: "",
          level: "INFO",
          category: "calc",
          message: "m",
        },
      }),
    ).toBe(false);
  });
});

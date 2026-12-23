/** @file 验证 @zaiji/logger 敏感路径/凭据/大快照自动脱敏及各传输通道契约。 */
import { describe, expect, it, vi } from "vitest";
import {
  createConsoleTransport,
  createLogger,
  createTauriBatchTransport,
  createWorkerTransport,
  isWorkerLogEnvelope,
  redactLogContext,
  redactMessageText,
  type LogRecord,
} from "../src/index.ts";

const BS = String.fromCharCode(92);

describe("@zaiji/logger 脱敏器与多端传输通道", () => {
  it("自动掩码 Windows/Unix 用户目录、敏感凭据字段与整份玩家御魂快照", () => {
    const winPath = `C:${BS}Users${BS}RealPlayerName${BS}AppData${BS}Local${BS}zaiji`;
    const maskedText = redactMessageText(
      `读取缓存 ${winPath} token=abcdef123456`,
    );
    expect(maskedText).not.toContain("RealPlayerName");
    expect(maskedText).not.toContain("abcdef123456");
    expect(maskedText).toContain("[USER]");
    expect(maskedText).toContain("token=[REDACTED]");

    const cyclic: Record<string, unknown> = { ok: true };
    cyclic.self = cyclic;

    const souls = Array.from({ length: 120 }, (_, idx) => ({
      id: idx,
      speed: 17.5,
    }));
    const sanitized = redactLogContext({
      sauth_cookie: "secret-cookie-value",
      apiKey: "sk-live-999",
      saveDir: "/Users/alice/Library/Caches",
      souls,
      cyclic,
    });

    expect(sanitized).toMatchObject({
      sauth_cookie: "[REDACTED]",
      apiKey: "[REDACTED]",
      saveDir: "/Users/[USER]/Library/Caches",
      souls: "[SnapshotCollection(count=120) redacted]",
      cyclic: { ok: true, self: "[Circular]" },
    });
  });

  it("Worker 传输通道封装标准信封且通过主线程类型守卫校验", () => {
    const posted: unknown[] = [];
    const transport = createWorkerTransport((env) => posted.push(env));
    const logger = createLogger({ transports: [transport] });

    logger
      .category("calc")
      .info("Worker 剪枝搜索完成", { context: { combos: 48200 } });
    expect(posted).toHaveLength(1);
    expect(isWorkerLogEnvelope(posted[0])).toBe(true);
    expect(isWorkerLogEnvelope({ type: "other" })).toBe(false);
  });

  it("TauriBatch 通道常规日志按阈值合并发送，遇到 ERROR 时立即同步触发刷盘", async () => {
    const batches: Array<readonly LogRecord[]> = [];
    const transport = createTauriBatchTransport({
      batchSize: 5,
      flushIntervalMs: 10_000,
      sendBatch: async (entries) => {
        batches.push(entries);
      },
    });
    const logger = createLogger({ transports: [transport] });

    logger.category("multi").info("启动第 1 个客户端实例");
    logger.category("multi").info("启动第 2 个客户端实例");
    expect(batches).toHaveLength(0);

    logger
      .category("multi")
      .error("第 3 个客户端窗口句柄绑定失败", { code: "MULTI_BIND_FAIL" });
    await logger.flush();

    expect(batches.length).toBeGreaterThanOrEqual(1);
    const flat = batches.flat();
    expect(flat).toHaveLength(3);
    expect(flat[2]?.level).toBe("ERROR");
  });

  it("Console 传输通道按级别分流至对应输出方法", () => {
    const sink = {
      debug: vi.fn(),
      info: vi.fn(),
      warn: vi.fn(),
      error: vi.fn(),
    };
    const logger = createLogger({
      minLevel: "DEBUG",
      transports: [createConsoleTransport(sink)],
    });

    logger.category("ui").debug("调试焦点环");
    logger.category("ui").info("应用外观已切换");
    logger.category("ui").warn("检测到减弱动画偏好");
    logger.category("ui").error("组件边界捕获渲染错误");

    expect(sink.debug).toHaveBeenCalledTimes(1);
    expect(sink.info).toHaveBeenCalledTimes(1);
    expect(sink.warn).toHaveBeenCalledTimes(1);
    expect(sink.error).toHaveBeenCalledTimes(1);
  });
});

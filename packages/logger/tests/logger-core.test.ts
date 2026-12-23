/** @file 验证 @zaiji/logger 分级过滤、六大分类、环形前情轨迹与异常归一化。 */
import { describe, expect, it } from "vitest";
import {
  LOG_CATEGORIES,
  LogRingBuffer,
  ZaijiError,
  createLogger,
  createMemoryTransport,
  normalizeUnknownError,
} from "../src/index.ts";

describe("@zaiji/logger 核心分级分类与前情轨迹", () => {
  it("按最小级别阈值过滤，并在 ERROR 时自动附带最近轨迹快照", () => {
    const memory = createMemoryTransport();
    let seq = 0;
    const logger = createLogger({
      minLevel: "INFO",
      transports: [memory],
      ringCapacity: 3,
      now: () => `2026-12-04T12:00:0${(seq += 1)}Z`,
    });

    const readerLog = logger.category("reader");
    readerLog.debug("这条调试日志应被过滤");
    readerLog.info("开始检测游戏客户端进程", { code: "READER_SCAN" });
    logger
      .category("multi")
      .warn("发现高 DPI 缩放窗口", { context: { dpiScale: 1.5 } });
    logger.category("calc").info("准备装载御魂池");
    logger.category("storage").info("归档索引校验完成");

    readerLog.error("读取进程内存超时", {
      code: "READER_TIMEOUT",
      retryable: true,
    });

    const records = memory.records();
    expect(records).toHaveLength(5);
    expect(records[0]?.message).toBe("开始检测游戏客户端进程");

    const errRecord = records[4];
    expect(errRecord?.level).toBe("ERROR");
    expect(errRecord?.retryable).toBe(true);
    expect(errRecord?.breadcrumbs).toHaveLength(3);
    expect(errRecord?.breadcrumbs?.map((b) => b.category)).toEqual([
      "multi",
      "calc",
      "storage",
    ]);
  });

  it("支持动态调整最低级别并安全归一化任意 unknown 错误", () => {
    const memory = createMemoryTransport();
    const logger = createLogger({ minLevel: "WARN", transports: [memory] });

    logger.category("ui").info("切换主题时不输出 INFO");
    expect(memory.records()).toHaveLength(0);

    logger.setMinLevel("DEBUG");
    expect(logger.getMinLevel()).toBe("DEBUG");
    logger.category("ui").debug("开启调试后可捕获 DEBUG");
    expect(memory.records()).toHaveLength(1);

    const appErr = new ZaijiError({
      category: "network",
      code: "BANNER_SYNC_OFFLINE",
      message: "官网绘卷预检离线静默跳过",
      retryable: true,
      context: { host: "yys.163.com" },
    });
    const captured = logger
      .category("ui")
      .captureError(appErr, "启动静默预检异常");
    expect(captured.category).toBe("network");
    expect(captured.code).toBe("BANNER_SYNC_OFFLINE");
    expect(captured.retryable).toBe(true);
    expect(captured.message).toContain("启动静默预检异常");

    expect(normalizeUnknownError("纯文本报错", "reader", "IPC_ERR")).toEqual({
      category: "reader",
      code: "IPC_ERR",
      message: "纯文本报错",
      retryable: false,
    });
    expect(LOG_CATEGORIES).toHaveLength(6);
  });

  it("LogRingBuffer 在超出容量时按 FIFO 顺序覆盖最旧条目", () => {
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
    expect(ring.snapshot().map((item) => item.message)).toEqual(["m2", "m3"]);
    ring.clear();
    expect(ring.size).toBe(0);
  });
});

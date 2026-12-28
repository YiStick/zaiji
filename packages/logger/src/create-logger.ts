/** @file @zaiji/logger 核心分类分级日志工厂，串联脱敏器、环形轨迹缓冲与传输通道。 */
import { normalizeUnknownError } from "./error-contract.ts";
import {
  redactLogContext,
  redactMessageText,
  toWellFormedUtf16,
} from "./redactor.ts";
import { DEFAULT_RING_CAPACITY, LogRingBuffer } from "./ring-buffer.ts";
import {
  LOG_LEVEL_WEIGHT,
  type BreadcrumbEntry,
  type CategoryLogger,
  type LogCategory,
  type LogLevel,
  type LogRecord,
  type LogTransport,
  type LogWriteMeta,
  type ZaijiLogger,
} from "./types.ts";

/** 创建根日志器实例的初始化参数。 */
export interface CreateLoggerOptions {
  /** 初始最低输出级别，默认 'INFO'。 */
  readonly minLevel?: LogLevel;
  /** 挂载的输出传输通道数组。 */
  readonly transports?: readonly LogTransport[];
  /** 前情轨迹环形缓冲容量，默认 30。 */
  readonly ringCapacity?: number;
  /** 可选自定义时钟函数（便于单测锁定确定性时间戳）。 */
  readonly now?: () => string;
}

/**
 * 创建全仓通用的分类分级结构化日志器。
 * @param options 最低级别、传输通道与环形缓冲配置。
 * @returns ZaijiLogger 实例。
 */
export function createLogger(options: CreateLoggerOptions = {}): ZaijiLogger {
  let minLevel: LogLevel = options.minLevel ?? "INFO";
  const transports: readonly LogTransport[] = options.transports
    ? [...options.transports]
    : [];
  const ringBuffer = new LogRingBuffer(
    options.ringCapacity ?? DEFAULT_RING_CAPACITY,
  );
  const clock = options.now ?? (() => new Date().toISOString());
  const categoryCache = new Map<LogCategory, CategoryLogger>();

  /** 写入一条结构化日志并分发至各传输通道；低于当前级别阈值的日志直接早退跳过脱敏开销。 */
  function writeLog(
    level: LogLevel,
    cat: LogCategory,
    rawMessage: string,
    meta?: LogWriteMeta,
  ): LogRecord | null {
    if (LOG_LEVEL_WEIGHT[level] < LOG_LEVEL_WEIGHT[minLevel]) {
      return null;
    }

    const safeMessage = redactMessageText(rawMessage);
    const timestamp = toWellFormedUtf16(clock());
    const safeCode = meta?.code ? toWellFormedUtf16(meta.code) : undefined;

    const safeContext = redactLogContext(meta?.context);
    const breadcrumbsSnapshot =
      level === "ERROR" ? ringBuffer.snapshot() : undefined;

    const record: LogRecord = {
      timestamp,
      level,
      category: cat,
      ...(safeCode ? { code: safeCode } : {}),
      message: safeMessage,
      ...(meta?.retryable !== undefined ? { retryable: meta.retryable } : {}),
      ...(safeContext !== undefined ? { context: safeContext } : {}),
      ...(breadcrumbsSnapshot && breadcrumbsSnapshot.length > 0
        ? { breadcrumbs: breadcrumbsSnapshot }
        : {}),
    };

    const crumb: BreadcrumbEntry = {
      timestamp,
      level,
      category: cat,
      message: safeMessage,
      ...(safeCode ? { code: safeCode } : {}),
    };
    ringBuffer.push(crumb);

    for (const transport of transports) {
      try {
        transport.write(record);
      } catch {
        // 单个日志传输通道故障不得反向中断主业务流程。
      }
    }
    return record;
  }

  /** 构建绑定特定业务分类的子日志器。 */
  function buildCategoryLogger(cat: LogCategory): CategoryLogger {
    return {
      category: cat,
      debug(message: string, meta?: LogWriteMeta): void {
        writeLog("DEBUG", cat, message, meta);
      },
      info(message: string, meta?: LogWriteMeta): void {
        writeLog("INFO", cat, message, meta);
      },
      warn(message: string, meta?: LogWriteMeta): void {
        writeLog("WARN", cat, message, meta);
      },
      error(message: string, meta?: LogWriteMeta): void {
        writeLog("ERROR", cat, message, meta);
      },
      captureError(
        err: unknown,
        fallbackMessage?: string,
        extraContext?: Readonly<Record<string, unknown>>,
      ): LogRecord {
        const normalized = normalizeUnknownError(err, cat);
        const mergedContext: Record<string, unknown> = {
          ...(normalized.context ?? {}),
          ...(extraContext ?? {}),
          ...(normalized.stackSummary
            ? { stack: normalized.stackSummary }
            : {}),
        };
        const displayMessage = fallbackMessage
          ? `${fallbackMessage}：${normalized.message}`
          : normalized.message;
        const written = writeLog("ERROR", normalized.category, displayMessage, {
          code: normalized.code,
          retryable: normalized.retryable,
          context:
            Object.keys(mergedContext).length > 0 ? mergedContext : undefined,
        });
        return (
          written ?? {
            timestamp: toWellFormedUtf16(clock()),
            level: "ERROR",
            category: normalized.category,
            code: toWellFormedUtf16(normalized.code),
            message: redactMessageText(displayMessage),
            retryable: normalized.retryable,
          }
        );
      },
    };
  }

  return {
    getMinLevel(): LogLevel {
      return minLevel;
    },
    setMinLevel(level: LogLevel): void {
      minLevel = level;
    },
    category(cat: LogCategory): CategoryLogger {
      const existing = categoryCache.get(cat);
      if (existing) return existing;
      const created = buildCategoryLogger(cat);
      categoryCache.set(cat, created);
      return created;
    },
    log: writeLog,
    breadcrumbs(): readonly BreadcrumbEntry[] {
      return ringBuffer.snapshot();
    },
    async flush(): Promise<void> {
      await Promise.allSettled(
        transports.map((item) => Promise.resolve(item.flush?.())),
      );
    },
    dispose(): void {
      for (const transport of transports) {
        try {
          transport.dispose?.();
        } catch {
          // 单个传输通道清理异常不得阻断其余通道释放。
        }
      }
    },
  };
}

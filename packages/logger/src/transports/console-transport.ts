/** @file 控制台日志传输通道，格式化输出已脱敏的结构化日志。 */
import type { LogRecord, LogTransport } from "../types.ts";

/** 最小化的控制台接收器签名，方便测试替身注入。 */
export interface ConsoleSink {
  debug(line: string, detail?: unknown): void;
  info(line: string, detail?: unknown): void;
  warn(line: string, detail?: unknown): void;
  error(line: string, detail?: unknown): void;
}

/**
 * 创建开发态与 CLI 使用的控制台输出通道。
 * @param sink 自定义输出汇，默认绑定全局 console。
 * @returns Console 传输通道实例。
 */
export function createConsoleTransport(
  sink: ConsoleSink = console,
): LogTransport {
  return {
    name: "console",
    write(record: LogRecord): void {
      const codeTag = record.code ? ` (${record.code})` : "";
      const prefix = `[${record.timestamp}] [${record.level}] [${record.category}]${codeTag} ${record.message}`;
      const payload =
        record.breadcrumbs && record.breadcrumbs.length > 0
          ? { ...record.context, breadcrumbs: record.breadcrumbs }
          : record.context;

      if (record.level === "ERROR") {
        if (payload !== undefined) sink.error(prefix, payload);
        else sink.error(prefix);
      } else if (record.level === "WARN") {
        if (payload !== undefined) sink.warn(prefix, payload);
        else sink.warn(prefix);
      } else if (record.level === "INFO") {
        if (payload !== undefined) sink.info(prefix, payload);
        else sink.info(prefix);
      } else if (payload !== undefined) {
        sink.debug(prefix, payload);
      } else {
        sink.debug(prefix);
      }
    },
  };
}

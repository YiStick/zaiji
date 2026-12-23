/** @file 内存日志传输通道，用于单元测试断言与前端诊断面板即时读取。 */
import type { LogRecord, LogTransport } from "../types.ts";

/** 带只读查询与清理接口的内存日志传输通道。 */
export interface MemoryTransport extends LogTransport {
  /** 返回当前缓存的全部结构化日志副本。 */
  records(): readonly LogRecord[];
  /** 清空内存中的日志记录。 */
  clear(): void;
}

/**
 * 创建固定上限的内存日志传输通道。
 * @param maxRecords 最大保留条数，默认 500。
 * @returns 可查询与清空的 MemoryTransport 实例。
 */
export function createMemoryTransport(maxRecords = 500): MemoryTransport {
  const limit = Math.max(1, Math.floor(maxRecords));
  const items: LogRecord[] = [];

  return {
    name: "memory",
    write(record: LogRecord): void {
      if (items.length >= limit) items.shift();
      items.push(record);
    },
    records(): readonly LogRecord[] {
      return [...items];
    },
    clear(): void {
      items.length = 0;
    },
  };
}

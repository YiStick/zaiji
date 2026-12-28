/** @file Web Worker 跨线程日志转发通道与主线程消息守卫。 */
import {
  LOG_CATEGORIES,
  LOG_LEVEL_WEIGHT,
  type LogCategory,
  type LogLevel,
  type LogRecord,
  type LogTransport,
} from "../types.ts";

/** Worker 向宿主线程转发结构化日志的固定消息信封类型标识。 */
export const WORKER_LOG_MESSAGE_TYPE = "zaiji:worker-log" as const;

/** Worker 日志跨线程传输信封结构。 */
export interface WorkerLogEnvelope {
  /** 固定鉴别标签，避免与御魂求解等业务消息混淆。 */
  readonly type: typeof WORKER_LOG_MESSAGE_TYPE;
  /** 已在 Worker 侧完成脱敏的日志记录。 */
  readonly record: LogRecord;
}

/**
 * 创建在 Web Worker 内使用的日志转发通道。
 * @param postMessage 注入的跨线程发送回调（如 self.postMessage）。
 * @returns Worker 传输通道实例。
 */
export function createWorkerTransport(
  postMessage: (envelope: WorkerLogEnvelope) => void,
): LogTransport {
  return {
    name: "worker-post",
    write(record: LogRecord): void {
      postMessage({ type: WORKER_LOG_MESSAGE_TYPE, record });
    },
  };
}

/** 判断未知值是否为严格普通对象字典（拒绝 Date / RegExp / Map / Set / TypedArray / Error 等内建类实例）。 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === null || proto === Object.prototype;
}

/** 校验单条前情轨迹条目运行时字段完整性。 */
function isValidBreadcrumbEntry(value: unknown): boolean {
  if (!isPlainRecord(value)) return false;
  return (
    typeof value.timestamp === "string" &&
    value.timestamp.length > 0 &&
    typeof value.level === "string" &&
    Object.hasOwn(LOG_LEVEL_WEIGHT, value.level as LogLevel) &&
    typeof value.category === "string" &&
    LOG_CATEGORIES.includes(value.category as LogCategory) &&
    typeof value.message === "string" &&
    (value.code === undefined || typeof value.code === "string")
  );
}

/**
 * 在主线程侧校验 Worker 消息是否为合法的日志转发信封（含可选字段运行时类型全覆盖校验）。
 * @param payload Worker message 事件的 unknown data。
 * @returns 是否为 WorkerLogEnvelope。
 */
export function isWorkerLogEnvelope(
  payload: unknown,
): payload is WorkerLogEnvelope {
  if (!isPlainRecord(payload) || payload.type !== WORKER_LOG_MESSAGE_TYPE) {
    return false;
  }
  const record = payload.record;
  if (!isPlainRecord(record)) return false;
  return (
    typeof record.timestamp === "string" &&
    record.timestamp.length > 0 &&
    typeof record.level === "string" &&
    Object.hasOwn(LOG_LEVEL_WEIGHT, record.level as LogLevel) &&
    typeof record.category === "string" &&
    LOG_CATEGORIES.includes(record.category as LogCategory) &&
    typeof record.message === "string" &&
    (record.code === undefined || typeof record.code === "string") &&
    (record.retryable === undefined || typeof record.retryable === "boolean") &&
    (record.context === undefined || isPlainRecord(record.context)) &&
    (record.breadcrumbs === undefined ||
      (Array.isArray(record.breadcrumbs) &&
        record.breadcrumbs.every(isValidBreadcrumbEntry)))
  );
}

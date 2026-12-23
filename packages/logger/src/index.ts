/** @file @zaiji/logger 零依赖分类分级日志、错误契约与脱敏基座显式具名公开出口。 */

/** 日志子包稳定标识，供单向依赖校验与初始化自检引用。 */
export const LOGGER_PACKAGE_ID = "@zaiji/logger" as const;

export {
  LOG_CATEGORIES,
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

export {
  ZaijiError,
  normalizeUnknownError,
  type NormalizedErrorInfo,
  type ZaijiErrorInit,
} from "./error-contract.ts";

export { redactLogContext, redactMessageText } from "./redactor.ts";

export { DEFAULT_RING_CAPACITY, LogRingBuffer } from "./ring-buffer.ts";

export { createLogger, type CreateLoggerOptions } from "./create-logger.ts";

export {
  createConsoleTransport,
  type ConsoleSink,
} from "./transports/console-transport.ts";

export {
  createMemoryTransport,
  type MemoryTransport,
} from "./transports/memory-transport.ts";

export {
  WORKER_LOG_MESSAGE_TYPE,
  createWorkerTransport,
  isWorkerLogEnvelope,
  type WorkerLogEnvelope,
} from "./transports/worker-transport.ts";

export {
  createTauriBatchTransport,
  type BatchLogSender,
  type TauriBatchTransportOptions,
} from "./transports/tauri-batch-transport.ts";

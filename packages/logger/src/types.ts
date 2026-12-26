/** @file @zaiji/logger 分级、六大业务分类、结构化日志记录与可插拔传输接口定义。 */

/** 日志严重级别，按诊断详细度由低到高排列。 */
export type LogLevel = "DEBUG" | "INFO" | "WARN" | "ERROR";

/** 六大业务日志分类，前后端与读取器统一对齐。 */
export type LogCategory =
  "reader" | "multi" | "calc" | "storage" | "network" | "ui";

/** 全部合法日志分类常量元组，供运行时校验与筛选面板枚举。 */
export const LOG_CATEGORIES: readonly LogCategory[] = [
  "reader",
  "multi",
  "calc",
  "storage",
  "network",
  "ui",
] as const;

/** 日志级别数值权重，用于最小输出级别阈值过滤。 */
export const LOG_LEVEL_WEIGHT: Readonly<Record<LogLevel, number>> = {
  DEBUG: 10,
  INFO: 20,
  WARN: 30,
  ERROR: 40,
} as const;

/** 环形缓冲区中保留的精简前情轨迹条目，用于 ERROR 发生时还原操作现场。 */
export interface BreadcrumbEntry {
  /** ISO-8601 时间戳。 */
  readonly timestamp: string;
  /** 轨迹事件级别。 */
  readonly level: LogLevel;
  /** 所属业务分类。 */
  readonly category: LogCategory;
  /** 脱敏后的简短描述。 */
  readonly message: string;
  /** 可选结构化错误码或事件码。 */
  readonly code?: string;
}

/** 前后端共用的单行 JSON 日志记录契约（对齐 Rust diagnostics 模块）。 */
export interface LogRecord {
  /** ISO-8601 UTC 时间戳。 */
  readonly timestamp: string;
  /** 日志级别。 */
  readonly level: LogLevel;
  /** 所属业务分类。 */
  readonly category: LogCategory;
  /** 可选标准错误码或业务阶段码。 */
  readonly code?: string;
  /** 脱敏后的主日志消息。 */
  readonly message: string;
  /** 当记录代表异常时，标识该故障是否支持用户重试。 */
  readonly retryable?: boolean;
  /** 经自动脱敏后的附加结构化上下文。 */
  readonly context?: Readonly<Record<string, unknown>>;
  /** 仅 ERROR 级别自动附带的最近前情轨迹快照。 */
  readonly breadcrumbs?: readonly BreadcrumbEntry[];
}

/** 写入单条结构化日志的可选元数据参数。 */
export interface LogWriteMeta {
  /** 结构化状态码或错误码。 */
  readonly code?: string;
  /** 是否支持重试恢复。 */
  readonly retryable?: boolean;
  /** 附加诊断上下文字段（写入前会自动脱敏）。 */
  readonly context?: Readonly<Record<string, unknown>>;
}

/** 可插拔日志输出通道契约（由宿主按运行环境注入 Console / Worker / TauriBatch / Memory）。 */
export interface LogTransport {
  /** 通道唯一标识名称。 */
  readonly name: string;
  /** 接收一条已完成脱敏与分级的日志记录。 */
  write(record: LogRecord): void;
  /** 主动刷出缓冲区内待落盘的日志记录。 */
  flush?(): Promise<void> | void;
  /** 停止后台重试定时器并释放通道资源（可选）。 */
  dispose?(): void;
}

/** 绑定固定业务分类的子日志器接口。 */
export interface CategoryLogger {
  /** 当前绑定的业务分类。 */
  readonly category: LogCategory;
  /** 记录调试明细日志。 */
  debug(message: string, meta?: LogWriteMeta): void;
  /** 记录常规关键流程节点。 */
  info(message: string, meta?: LogWriteMeta): void;
  /** 记录可降级处理的告警。 */
  warn(message: string, meta?: LogWriteMeta): void;
  /** 记录错误并自动附带环形缓冲最近前情轨迹。 */
  error(message: string, meta?: LogWriteMeta): void;
  /** 捕获 unknown 异常，归一为结构化契约后记录 ERROR 日志。 */
  captureError(
    err: unknown,
    fallbackMessage?: string,
    extraContext?: Readonly<Record<string, unknown>>,
  ): LogRecord;
}

/** 根日志器实例接口。 */
export interface ZaijiLogger {
  /** 读取当前生效的最低输出级别。 */
  getMinLevel(): LogLevel;
  /** 动态调整最低输出级别。 */
  setMinLevel(level: LogLevel): void;
  /** 获取指定业务分类的专用子日志器。 */
  category(cat: LogCategory): CategoryLogger;
  /** 直接写入指定级别与分类的日志。 */
  log(
    level: LogLevel,
    cat: LogCategory,
    message: string,
    meta?: LogWriteMeta,
  ): LogRecord | null;
  /** 获取环形缓冲区内最近的前情轨迹快照。 */
  breadcrumbs(): readonly BreadcrumbEntry[];
  /** 刷出所有已挂载传输通道的缓冲队列。 */
  flush(): Promise<void>;
  /** 释放所有已挂载传输通道的后台定时器与积压缓冲。 */
  dispose(): void;
}

/** @file 统一结构化错误契约与 unknown 异常安全归一化工具。 */
import type { LogCategory } from "./types.ts";

const LF = String.fromCharCode(10);

/** 结构化应用错误初始化参数。 */
export interface ZaijiErrorInit {
  /** 所属业务分类。 */
  readonly category: LogCategory;
  /** 稳定错误码（如 READER_TIMEOUT、STORAGE_WRITE_FAILED）。 */
  readonly code: string;
  /** 面向用户或日志的可读说明。 */
  readonly message: string;
  /** 该错误是否可通过重试恢复。 */
  readonly retryable?: boolean;
  /** 附加诊断字段。 */
  readonly context?: Readonly<Record<string, unknown>>;
  /** 原始底层错误对象。 */
  readonly cause?: unknown;
}

/** 归一化后的只读错误摘要，保证外部 unknown 错误安全进入日志与 UI 提示。 */
export interface NormalizedErrorInfo {
  /** 所属业务分类。 */
  readonly category: LogCategory;
  /** 稳定错误码。 */
  readonly code: string;
  /** 错误消息文本。 */
  readonly message: string;
  /** 是否允许重试。 */
  readonly retryable: boolean;
  /** 截取前 5 行的精简调用栈摘要（若存在）。 */
  readonly stackSummary?: string;
  /** 合并后的上下文信息。 */
  readonly context?: Readonly<Record<string, unknown>>;
}

/** 崽记统一结构化异常类，携带分类、错误码与可重试标记。 */
export class ZaijiError extends Error {
  readonly category: LogCategory;
  readonly code: string;
  readonly retryable: boolean;
  readonly context?: Readonly<Record<string, unknown>>;

  /** @param init 结构化异常构造参数。 */
  constructor(init: ZaijiErrorInit) {
    super(
      init.message,
      init.cause !== undefined ? { cause: init.cause } : undefined,
    );
    this.name = "ZaijiError";
    this.category = init.category;
    this.code = init.code;
    this.retryable = Boolean(init.retryable);
    this.context = init.context;
  }
}

/** 判断未知值是否为普通键值字典。@param value 待检值。@returns 是否为非数组对象。 */
function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** 压缩错误栈至前 5 行，避免超长框架调用栈撑爆单行日志。@param stack 原始栈文本。@returns 精简栈。 */
function summarizeStack(stack: string | undefined): string | undefined {
  if (!stack) return undefined;
  return stack
    .split(LF)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 5)
    .join(" | ");
}

/**
 * 将任意 unknown 异常安全转换为 NormalizedErrorInfo。
 * @param err 捕获的未知异常值。
 * @param fallbackCategory 未携带分类时的默认业务分类。
 * @param fallbackCode 未携带错误码时的默认编码。
 * @returns 结构化只读错误摘要。
 */
export function normalizeUnknownError(
  err: unknown,
  fallbackCategory: LogCategory = "ui",
  fallbackCode = "UNEXPECTED_ERROR",
): NormalizedErrorInfo {
  if (err instanceof ZaijiError) {
    return {
      category: err.category,
      code: err.code,
      message: err.message,
      retryable: err.retryable,
      stackSummary: summarizeStack(err.stack),
      context: err.context,
    };
  }
  if (err instanceof Error) {
    return {
      category: fallbackCategory,
      code: err.name && err.name !== "Error" ? err.name : fallbackCode,
      message: err.message || "发生未命名异常",
      retryable: false,
      stackSummary: summarizeStack(err.stack),
    };
  }
  if (typeof err === "string") {
    return {
      category: fallbackCategory,
      code: fallbackCode,
      message: err || "发生空字符串错误",
      retryable: false,
    };
  }
  if (isPlainRecord(err)) {
    const code =
      typeof err.code === "string" && err.code ? err.code : fallbackCode;
    const message =
      typeof err.message === "string" && err.message
        ? err.message
        : "外部返回未说明的结构化错误";
    const retryable =
      typeof err.retryable === "boolean" ? err.retryable : false;
    return { category: fallbackCategory, code, message, retryable };
  }
  return {
    category: fallbackCategory,
    code: fallbackCode,
    message: String(err ?? "未知异常"),
    retryable: false,
  };
}

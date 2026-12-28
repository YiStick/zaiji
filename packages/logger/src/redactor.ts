/** @file 敏感凭据、本机用户路径、二进制视图与大体积玩家快照自动脱敏器。 */
import {
  AUTH_KNOWN_SCHEME_RE,
  AUTH_QUOTED_OTHER_RE,
  AUTH_UNQUOTED_COLON_RE,
  AUTH_UNQUOTED_EQ_RE,
  BEARER_SECRET_RE,
  COOKIE_HEADER_RE,
  COOKIE_QUOTED_HEADER_RE,
  ENCODED_USER_PATH_RE,
  INLINE_SECRET_JSON_RE,
  INLINE_SECRET_QUOTED_RE,
  INLINE_SECRET_TEXT_RE,
  SENSITIVE_KEY_RE,
  SNAPSHOT_COLLECTION_KEY_RE,
  UNC_USER_PATH_LEAF_RE,
  UNC_USER_PATH_WITH_SUB_RE,
  UNIX_USER_PATH_LEAF_RE,
  UNIX_USER_PATH_WITH_SUB_RE,
  URL_CREDENTIAL_RE,
  WINDOWS_USER_PATH_LEAF_RE,
  WINDOWS_USER_PATH_WITH_SUB_RE,
} from "./redactor-patterns.ts";
import {
  setOwnField,
  sliceUtf16Safe,
  toWellFormedUtf16,
} from "./utf16-safe.ts";
export { sliceUtf16Safe, toWellFormedUtf16 } from "./utf16-safe.ts";

const MAX_STRING_LENGTH = 512;
const MAX_REGEX_SCAN_LENGTH = MAX_STRING_LENGTH * 4;
const MAX_ARRAY_ITEMS = 20;
const MAX_OBJECT_KEYS = 50;
const ALREADY_TRUNCATED_RE = /^(.*)\.\.\.\[truncated:(\d+)\]$/s;

/** 对已预裁剪文本单趟应用全部路径与凭据脱敏规则。 */
function applyRedactionRules(clipped: string): string {
  return clipped
    .replace(UNC_USER_PATH_WITH_SUB_RE, "$1[USER]")
    .replace(UNC_USER_PATH_LEAF_RE, "$1[USER]")
    .replace(WINDOWS_USER_PATH_WITH_SUB_RE, "$1[USER]")
    .replace(WINDOWS_USER_PATH_LEAF_RE, "$1[USER]")
    .replace(UNIX_USER_PATH_WITH_SUB_RE, "$1[USER]")
    .replace(UNIX_USER_PATH_LEAF_RE, "$1[USER]")
    .replace(ENCODED_USER_PATH_RE, "$1[USER]")
    .replace(URL_CREDENTIAL_RE, "$1[REDACTED]$3")
    .replace(COOKIE_QUOTED_HEADER_RE, "$1$2[REDACTED]$1")
    .replace(INLINE_SECRET_QUOTED_RE, "$1$2[REDACTED]$2")
    .replace(COOKIE_HEADER_RE, "$1[REDACTED]")
    .replace(AUTH_KNOWN_SCHEME_RE, "$1[REDACTED]")
    .replace(AUTH_QUOTED_OTHER_RE, "$1$2[REDACTED]$2")
    .replace(AUTH_UNQUOTED_COLON_RE, "$1[REDACTED]")
    .replace(AUTH_UNQUOTED_EQ_RE, "$1[REDACTED]")
    .replace(BEARER_SECRET_RE, "$1[REDACTED]")
    .replace(INLINE_SECRET_JSON_RE, "$1[REDACTED]")
    .replace(INLINE_SECRET_TEXT_RE, "$1[REDACTED]");
}

/** 对截断至 512 码元的前缀再做一次不动点重脱敏与代理对对齐，消除半截方案名在跨线程二次调用时的漂移。 */
function finalizeTruncated(prefix: string, totalLen: number): string {
  const remasked = toWellFormedUtf16(
    applyRedactionRules(sliceUtf16Safe(prefix, MAX_STRING_LENGTH)),
  );
  const origLen = Math.max(totalLen, remasked.length);
  return `${sliceUtf16Safe(remasked, MAX_STRING_LENGTH)}...[truncated:${origLen}]`;
}

/**
 * 脱敏单段消息或字符串值中的本机用户名路径、协议头、URL 凭据与内联密钥，保证超长截断跨线程二次调用严格幂等。
 * @param text 原始字符串。
 * @returns 脱敏、限长且严格良构的安全 UTF-16 字符串。
 */
export function redactMessageText(text: string): string {
  const prevTrunc =
    text.length <= MAX_STRING_LENGTH + 32
      ? ALREADY_TRUNCATED_RE.exec(text)
      : null;
  if (prevTrunc && prevTrunc[1]!.length <= MAX_STRING_LENGTH) {
    return finalizeTruncated(prevTrunc[1]!, Number(prevTrunc[2]!));
  }
  const clipped = sliceUtf16Safe(text, MAX_REGEX_SCAN_LENGTH);
  const extraChars = text.length - clipped.length;
  const masked = applyRedactionRules(clipped);
  const effectiveLength = masked.length + extraChars;
  return effectiveLength > MAX_STRING_LENGTH
    ? finalizeTruncated(masked, effectiveLength)
    : toWellFormedUtf16(masked);
}

/** 内部递归脱敏实现，跟踪对象引用深度与循环引用（支持非循环共享引用回溯）。 */
function sanitizeValue(
  value: unknown,
  depth: number,
  seen: Set<object>,
  parentKey?: string,
): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "boolean" || typeof value === "number") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "string") return redactMessageText(value);
  if (typeof value !== "object") return redactMessageText(String(value));
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? "[Invalid Date]"
      : value.toISOString();
  }
  if (value instanceof URL) return redactMessageText(value.toString());
  if (value instanceof RegExp) return redactMessageText(value.toString());
  if (value instanceof Error) {
    return {
      name: redactMessageText(value.name),
      message: redactMessageText(value.message),
    };
  }
  if (value instanceof Map) return `[Map(size=${value.size})]`;
  if (value instanceof Set) return `[Set(size=${value.size})]`;
  if (value instanceof ArrayBuffer) {
    return `[ArrayBuffer(byteLength=${value.byteLength})]`;
  }
  if (
    typeof SharedArrayBuffer !== "undefined" &&
    value instanceof SharedArrayBuffer
  ) {
    return `[SharedArrayBuffer(byteLength=${value.byteLength})]`;
  }
  if (ArrayBuffer.isView(value)) {
    const tag = toWellFormedUtf16(value.constructor?.name || "TypedArray");
    return `[${tag}(byteLength=${value.byteLength})]`;
  }
  if (seen.has(value)) return "[Circular]";
  if (depth <= 0) return "[MaxDepthExceeded]";
  seen.add(value);
  try {
    if (Array.isArray(value)) {
      if (parentKey && SNAPSHOT_COLLECTION_KEY_RE.test(parentKey)) {
        return `[SnapshotCollection(count=${value.length}) redacted]`;
      }
      if (value.length > MAX_ARRAY_ITEMS) {
        return {
          summary: `[Array(length=${value.length}) truncated]`,
          preview: value
            .slice(0, 5)
            .map((item) => sanitizeValue(item, depth - 1, seen)),
        };
      }
      return value.map((item) => sanitizeValue(item, depth - 1, seen));
    }

    const record = value as Record<string, unknown>;
    const keys = Object.keys(record);
    if (
      parentKey &&
      SNAPSHOT_COLLECTION_KEY_RE.test(parentKey) &&
      keys.length > MAX_ARRAY_ITEMS
    ) {
      return `[SnapshotMap(keys=${keys.length}) redacted]`;
    }

    const output: Record<string, unknown> = {};
    const visibleKeys =
      keys.length > MAX_OBJECT_KEYS ? keys.slice(0, MAX_OBJECT_KEYS) : keys;
    for (const key of visibleKeys) {
      const safeKey = redactMessageText(key);
      if (SENSITIVE_KEY_RE.test(key)) {
        setOwnField(output, safeKey, "[REDACTED]");
        continue;
      }
      let rawProp: unknown;
      try {
        rawProp = record[key];
      } catch {
        setOwnField(output, safeKey, "[ThrownOnAccess]");
        continue;
      }
      setOwnField(
        output,
        safeKey,
        sanitizeValue(rawProp, depth - 1, seen, key),
      );
    }
    if (keys.length > MAX_OBJECT_KEYS) {
      setOwnField(output, "__truncatedKeys", keys.length - MAX_OBJECT_KEYS);
    }
    return output;
  } finally {
    seen.delete(value);
  }
}

/**
 * 对日志附加 context 字典执行深度脱敏、循环引用保护与大快照摘要折叠。
 * @param context 原始上下文字典。
 * @param maxDepth 最大递归层级，默认 4 层。
 * @returns 脱敏后的安全只读字典。
 */
export function redactLogContext(
  context: Readonly<Record<string, unknown>> | undefined,
  maxDepth = 4,
): Readonly<Record<string, unknown>> | undefined {
  if (!context) return undefined;
  const result = sanitizeValue(context, maxDepth, new Set<object>());
  return result !== null && typeof result === "object" && !Array.isArray(result)
    ? (result as Readonly<Record<string, unknown>>)
    : { value: result };
}

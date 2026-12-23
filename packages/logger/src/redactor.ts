/** @file 敏感凭据、本机用户路径与大体积玩家快照自动脱敏器。 */

/** 命中即强制掩码的敏感字段名模式（忽略大小写与连字符）。 */
const SENSITIVE_KEY_RE =
  /(?:token|cookie|password|passwd|secret|sauth|session|credential|authorization|api[-_]?key)/i;

/** 整份账号快照常见大集合字段名，防止数千枚御魂或式神原样刷入日志。 */
const SNAPSHOT_COLLECTION_KEY_RE =
  /^(?:souls|soul_list|heroes|shikigami|hero_equips|equip_presets|realm_cards|skin_list|head_frames)$/i;

/** 匹配 Windows 与类 Unix 用户主目录中的真实系统用户名段落。 */
const BS = String.fromCharCode(92);
const SEP_CLASS = `[/${BS}${BS}]`;
const NOT_SEP_CLASS = `[^/${BS}${BS} "'`;
const WINDOWS_USER_PATH_RE = new RegExp(
  `([A-Za-z]:${SEP_CLASS}+Users${SEP_CLASS}+)(${NOT_SEP_CLASS}]+)`,
  "gi",
);
const UNIX_USER_PATH_RE = /(\/(?:Users|home)\/)([^/\s"']+)/g;

/** 匹配 URL 查询串、JSON 键值对或 Bearer 头中的内联凭据。 */
const INLINE_SECRET_TEXT_RE =
  /(["']?(?:token|cookie|password|secret|sauth|session_id|api[-_]?key)["']?\s*[=:]\s*["']?)([^\s&"',;]+)/gi;
const BEARER_SECRET_RE = /\b(Bearer\s+)([A-Za-z0-9._~+/=-]+)/gi;

/** 单字段字符串允许保留的最大字符长度。 */
const MAX_STRING_LENGTH = 512;

/** 普通数组在日志中保留的最大预览元素数。 */
const MAX_ARRAY_ITEMS = 20;

/**
 * 脱敏单段消息或字符串值中的本机用户名路径、内联凭据并限制超长文本。
 * @param text 原始字符串。
 * @returns 脱敏且限长后的安全字符串。
 */
export function redactMessageText(text: string): string {
  const masked = text
    .replace(WINDOWS_USER_PATH_RE, "$1[USER]")
    .replace(UNIX_USER_PATH_RE, "$1[USER]")
    .replace(BEARER_SECRET_RE, "$1[REDACTED]")
    .replace(INLINE_SECRET_TEXT_RE, "$1[REDACTED]");
  return masked.length > MAX_STRING_LENGTH
    ? `${masked.slice(0, MAX_STRING_LENGTH)}...[truncated:${masked.length}]`
    : masked;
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
  if (typeof value !== "object") return String(value);

  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? "[Invalid Date]"
      : value.toISOString();
  }
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Error) {
    return { name: value.name, message: redactMessageText(value.message) };
  }
  if (value instanceof Map) return `[Map(size=${value.size})]`;
  if (value instanceof Set) return `[Set(size=${value.size})]`;

  if (seen.has(value)) return "[Circular]";
  if (depth <= 0) return "[MaxDepthExceeded]";
  seen.add(value);

  try {
    if (Array.isArray(value)) {
      if (parentKey && SNAPSHOT_COLLECTION_KEY_RE.test(parentKey)) {
        return `[SnapshotCollection(count=${value.length}) redacted]`;
      }
      if (value.length > MAX_ARRAY_ITEMS) {
        const head = value
          .slice(0, 5)
          .map((item) => sanitizeValue(item, depth - 1, seen));
        return {
          summary: `[Array(length=${value.length}) truncated]`,
          preview: head,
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
    for (const key of keys) {
      if (SENSITIVE_KEY_RE.test(key)) {
        output[key] = "[REDACTED]";
      } else {
        output[key] = sanitizeValue(record[key], depth - 1, seen, key);
      }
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

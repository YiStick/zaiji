/** @file @zaiji/logger 敏感字段名、协议头、内联凭据与跨平台用户主目录脱敏正则定义。 */

/** 命中即强制掩码的敏感字段名模式（忽略大小写与连字符）。 */
export const SENSITIVE_KEY_RE =
  /(?:token|cookie|password|passwd|secret|sauth|session|credential|authorization|api[-_]?key)/i;

/** 整份账号快照常见大集合字段名，防止数千枚御魂或式神原样刷入日志。 */
export const SNAPSHOT_COLLECTION_KEY_RE =
  /^(?:souls|soul_list|heroes|shikigami|hero_equips|equip_presets|realm_cards|skin_list|head_frames)$/i;

/** 匹配带后续路径分隔符的 Windows 用户主目录（支持含空格用户名如 `C:\Users\John Doe\AppData`，且不跨盘符冒号）。 */
export const WINDOWS_USER_PATH_WITH_SUB_RE =
  /([A-Za-z]:[\\/]+Users[\\/]+)([^\\/:*?"<>|\r\n']{1,64}?)(?=[\\/])/gi;

/** 匹配末尾无后续斜杠的 Windows 用户主目录叶节点（不吞后续空格与普通英文单词）。 */
export const WINDOWS_USER_PATH_LEAF_RE =
  /([A-Za-z]:[\\/]+Users[\\/]+)(?!\[USER\])([^\\/:*?"<>|\s']+)/gi;

/** 匹配带后续斜杠的类 Unix 用户主目录（支持含空格用户名如 `/Users/John Doe/Library`）。 */
export const UNIX_USER_PATH_WITH_SUB_RE =
  /(\/(?:Users|home)\/)([^/:*?"<>|\r\n']{1,64}?)(?=\/)/g;

/** 匹配末尾无后续斜杠的类 Unix 用户主目录叶节点。 */
export const UNIX_USER_PATH_LEAF_RE =
  /(\/(?:Users|home)\/)(?!\[USER\])([^/\s"']+)/g;

/** 匹配整行 Cookie / Set-Cookie 协议头（避免遇到分号截断导致后续 Cookie 段泄露）。 */
export const COOKIE_HEADER_RE = /\b((?:Set-)?Cookie\s*:\s*)([^\r\n"']+)/gi;

/** 匹配 Authorization 协议头或键值对（保留可选的 Bearer / Basic / Token / Digest 方案名并掩码凭据本体）。 */
export const AUTH_HEADER_RE =
  /(["']?\bAuthorization["']?\s*[=:]\s*["']?(?:(?:Bearer|Basic|Token|Digest)\s+)?)(?!\[REDACTED\])([^\s&"',;]+)/gi;

/** 匹配裸 Bearer 令牌片段。 */
export const BEARER_SECRET_RE =
  /\b(Bearer\s+)(?!\[REDACTED\])([A-Za-z0-9._~+/=-]+)/gi;

/** 匹配 URL 内嵌用户名与密码凭据（如 `https://user:pass@host`）。 */
export const URL_CREDENTIAL_RE =
  /(\b[a-z][a-z0-9+.-]*:\/\/)(?!\[REDACTED\]@)([^/\s:@]+:[^/\s@]+)(@)/gi;

/** 匹配 URL 查询串、JSON 键值对或环境变量文本中的内联凭据。 */
export const INLINE_SECRET_TEXT_RE =
  /(["']?(?:token|cookie|password|passwd|secret|sauth|session(?:_id)?|credential|api[-_]?key)["']?\s*[=:]\s*["']?)(?!\[REDACTED\])([^\s&"',;]+)/gi;

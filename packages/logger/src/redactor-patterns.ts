/** @file @zaiji/logger 敏感字段名、协议头、内联凭据与跨平台用户主目录脱敏正则定义。 */

/** 命中即强制掩码的敏感字段名模式（忽略大小写、下划线与连字符）。 */
export const SENSITIVE_KEY_RE =
  /(?:token|cookie|password|passwd|secret|sauth|session|credential|authorization|api[-_]?key|private[-_]?key|signing[-_]?key|access[-_]?key|secret[-_]?key|client[-_]?secret|jwt|auth[-_]?token)/i;

/** 整份账号快照常见大集合字段名，防止数千枚御魂或式神原样刷入日志。 */
export const SNAPSHOT_COLLECTION_KEY_RE =
  /^(?:souls|soul_list|heroes|shikigami|hero_equips|equip_presets|realm_cards|skin_list|head_frames)$/i;

/** 匹配带后续路径分隔符的 Windows 用户主目录（支持含空格用户名，排除括号引号等定界符）。 */
export const WINDOWS_USER_PATH_WITH_SUB_RE =
  /([A-Za-z]:[\\/]+Users[\\/]+)([^\\/:*?"<>|\r\n'()[\]{},;]{1,64}?)(?=[\\/])/gi;

/** 匹配末尾无后续斜杠的 Windows 用户主目录叶节点（不吞后续空格、括号或标点）。 */
export const WINDOWS_USER_PATH_LEAF_RE =
  /([A-Za-z]:[\\/]+Users[\\/]+)(?!\[USER\])([^\\/:*?"<>|\s'()[\]{},;]+)/gi;

/** 匹配带后续斜杠的类 Unix 用户主目录（支持含空格用户名，排除括号引号等定界符）。 */
export const UNIX_USER_PATH_WITH_SUB_RE =
  /(\/(?:Users|home)\/)([^/:*?"<>|\r\n'()[\]{},;]{1,64}?)(?=\/)/g;

/** 匹配末尾无后续斜杠的类 Unix 用户主目录叶节点。 */
export const UNIX_USER_PATH_LEAF_RE =
  /(\/(?:Users|home)\/)(?!\[USER\])([^/\s"'()[\]{},;]+)/g;

/** 匹配带后续分隔符的 UNC / WSL 网络共享用户目录（如 `\\localhost\c$\Users\<user>\...`、`\\wsl.localhost\Ubuntu\home\<user>\...`）。 */
export const UNC_USER_PATH_WITH_SUB_RE =
  /([\\/]{2}(?:wsl(?:\.localhost|\$)[\\/]+[^\\/:*?"<>|\s]+[\\/]+home|(?!wsl(?:\.localhost|\$)\b)[^\\/:*?"<>|\s]+[\\/]+(?:[A-Za-z]\$[\\/]+)?Users)[\\/]+)([^\\/:*?"<>|\r\n'()[\]{},;]{1,64}?)(?=[\\/])/gi;

/** 匹配末尾无后续斜杠的 UNC / WSL 网络共享用户目录叶节点。 */
export const UNC_USER_PATH_LEAF_RE =
  /([\\/]{2}(?:wsl(?:\.localhost|\$)[\\/]+[^\\/:*?"<>|\s]+[\\/]+home|(?!wsl(?:\.localhost|\$)\b)[^\\/:*?"<>|\s]+[\\/]+(?:[A-Za-z]\$[\\/]+)?Users)[\\/]+)(?!\[USER\])([^\\/:*?"<>|\s'()[\]{},;]+)/gi;

/** 匹配 URL 百分号编码的用户主目录片段（如 `Users%5C<user>`、`Users%2F<user>`、`home%2F<user>`）。 */
export const ENCODED_USER_PATH_RE =
  /(\b(?:Users|home)%2[fF]|\bUsers%5[cC])(?!\[USER\])((?:%(?!2[fF]|5[cC])[0-9a-fA-F]{2}|[^%/?#&\s"'()[\]{},;])+)/gi;

/** 匹配整行 Cookie / Set-Cookie 协议头（避免遇到分号截断导致后续 Cookie 段泄露）。 */
export const COOKIE_HEADER_RE = /\b((?:Set-)?Cookie\s*:\s*)([^\r\n"']+)/gi;

/** 匹配已知单令牌方案（Bearer / Basic / Token）的 Authorization 头并保留方案前缀（二次调用幂等）。 */
export const AUTH_KNOWN_SCHEME_RE =
  /(["']?\bAuthorization["']?\s*[=:]\s*["']?(?:Bearer|Basic|Token)\s+)(?!\[REDACTED\])([^\s&"',;]+)/gi;

/** 匹配引号包裹的自定义/多段 Authorization 值（如 JSON 中的 `"Authorization": "ApiKey sk-..."` 或 Digest）。 */
export const AUTH_QUOTED_OTHER_RE =
  /(["']?\bAuthorization["']?\s*[=:]\s*)(["'])(?!\[REDACTED\]\2|(?:Bearer|Basic|Token)\s+\[REDACTED\]\2)(?:\\.|(?!\2)[^\r\n\\])+\2/gi;

/** 匹配未加外层引号的 `Authorization:` 协议头整段凭据（覆盖 Digest 多段键值对与 ApiKey/Bot/Negotiate 等未知方案）。 */
export const AUTH_UNQUOTED_COLON_RE =
  /(\bAuthorization\s*:\s*)(?!["'])(?!\[REDACTED\](?=$|[\s&"',;\r\n\]})])|(?:Bearer|Basic|Token)\s+\[REDACTED\](?=$|[\s&"',;\r\n\]})]))([^\s\r\n"'](?:[\w-]+="[^"\r\n]*"|[^\r\n"'])*)/gi;

/** 匹配未加外层引号的 `Authorization=` 查询参数或环境变量凭据。 */
export const AUTH_UNQUOTED_EQ_RE =
  /(\bAuthorization\s*=\s*)(?!["'])(?!\[REDACTED\](?=$|[\s&"',;\r\n\]})])|(?:Bearer|Basic|Token)\s+\[REDACTED\](?=$|[\s&"',;\r\n\]})]))([^\s&"',;\r\n]+)/gi;

/** 匹配裸 Bearer 令牌片段。 */
export const BEARER_SECRET_RE =
  /\b(Bearer\s+)(?!\[REDACTED\])([A-Za-z0-9._~+/=-]+)/gi;

/** 匹配 URL 内嵌用户名与密码凭据（如 `https://user:pass@host`）。 */
export const URL_CREDENTIAL_RE =
  /(\b[a-z][a-z0-9+.-]*:\/\/)(?!\[REDACTED\]@)([^/\s:@]+:[^/\s@]+)(@)/gi;

/** 匹配内联花括号 JSON 凭据块（如 `sauth={"gameid":"g37","sessionid":"..."}`）。 */
export const INLINE_SECRET_JSON_RE =
  /(["']?\b(?:token|cookie|password|passwd|secret|sauth|session|credential|api[-_]?key|private[-_]?key|signing[-_]?key|access[-_]?key|secret[-_]?key|client[-_]?secret|jwt|auth[-_]?token)[-_a-z0-9]*["']?\s*[=:]\s*)\{[^{}\r\n]*(?:\{[^{}\r\n]*\}[^{}\r\n]*)*\}/gi;

/** 匹配 URL 查询串、JSON 键值对或环境变量文本中的内联凭据（支持词根后缀如 `sessionid=`、`private_key=`）。 */
export const INLINE_SECRET_TEXT_RE =
  /(["']?\b(?:token|cookie|password|passwd|secret|sauth|session|credential|api[-_]?key|private[-_]?key|signing[-_]?key|access[-_]?key|secret[-_]?key|client[-_]?secret|jwt|auth[-_]?token)[-_a-z0-9]*["']?\s*[=:]\s*["']?)(?!\[REDACTED\])([^\s&"',;\r\n}]+)/gi;

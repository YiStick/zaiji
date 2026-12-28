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

/** 匹配带后续分隔符的 UNC / WSL / 扩展前缀 `\\?\UNC\` 网络共享用户目录。 */
export const UNC_USER_PATH_WITH_SUB_RE =
  /([\\/]{2}(?:[?.][\\/]+UNC[\\/]+)?(?:wsl(?:\.localhost|\$)[\\/]+[^\\/:*?"<>|\s]+[\\/]+home|(?!wsl(?:\.localhost|\$)\b)[^\\/:*?"<>|\s]+[\\/]+(?:[A-Za-z]\$[\\/]+)?Users)[\\/]+)([^\\/:*?"<>|\r\n'()[\]{},;]{1,64}?)(?=[\\/])/gi;

/** 匹配末尾无后续斜杠的 UNC / WSL / 扩展前缀 `\\?\UNC\` 网络共享用户目录叶节点。 */
export const UNC_USER_PATH_LEAF_RE =
  /([\\/]{2}(?:[?.][\\/]+UNC[\\/]+)?(?:wsl(?:\.localhost|\$)[\\/]+[^\\/:*?"<>|\s]+[\\/]+home|(?!wsl(?:\.localhost|\$)\b)[^\\/:*?"<>|\s]+[\\/]+(?:[A-Za-z]\$[\\/]+)?Users)[\\/]+)(?!\[USER\])([^\\/:*?"<>|\s'()[\]{},;]+)/gi;

/** 匹配 URL 百分号编码的用户主目录片段（如 `Users%5C<user>`、`Users%2F<user>`、`home%2F<user>`）。 */
export const ENCODED_USER_PATH_RE =
  /(\b(?:Users|home)%2[fF]|\bUsers%5[cC])(?!\[USER\])((?:%(?!2[fF]|5[cC])[0-9a-fA-F]{2}|[^%/?#&\s"'()[\]{},;])+)/gi;

/** 匹配外层引号包裹的整段非空 Cookie / Set-Cookie 协议头（如 `curl -H "Cookie: a=1; b=2"`、`{"raw":"Cookie: ..."}`）。 */
export const COOKIE_QUOTED_HEADER_RE =
  /(["'])((?:Set-)?Cookie\s*:\s*)(?!\s|\1)(?!\[REDACTED\]\1)(?:\\.|(?!\1)[^\r\n\\])+\1/gi;

/** 匹配未加外层引号的整行非空 Cookie / Set-Cookie 协议头（排除 `"Set-Cookie:` 连字符拆词与空值空格回退）。 */
export const COOKIE_HEADER_RE =
  /(?<!["'-])\b((?:Set-)?Cookie\s*:\s*)(?!\[REDACTED\])([^\s\r\n"'][^\r\n]*)/gi;

/** 匹配已知单令牌方案（Bearer / Basic / Token）的 Authorization / Proxy-Authorization 头并保留方案前缀（二次调用幂等）。 */
export const AUTH_KNOWN_SCHEME_RE =
  /(["']?(?<![a-z0-9_-])(?:[a-z0-9_-]{1,32}-)?Authorization["']?\s*[=:]\s*["']?(?:Bearer|Basic|Token)\s+)(?!\[REDACTED\])([^\s&"',;]+)/gi;

/** 匹配引号包裹的自定义/多段 Authorization 值（如 JSON 中的 `"Authorization": "ApiKey sk-..."` 或 Digest）。 */
export const AUTH_QUOTED_OTHER_RE =
  /(["']?(?<![a-z0-9_-])(?:[a-z0-9_-]{1,32}-)?Authorization["']?\s*[=:]\s*)(["'])(?!\s*\[REDACTED\]\2|\s*(?:Bearer|Basic|Token)\s+\[REDACTED\]\2)(?:\\.|(?!\2)[^\r\n\\])+\2/gi;

/** 匹配未加外层引号的 `Authorization:` 协议头整段凭据（覆盖 Digest 多段键值对与 ApiKey/Bot/Negotiate 等未知方案）。 */
export const AUTH_UNQUOTED_COLON_RE =
  /((?<![a-z0-9_-])(?:[a-z0-9_-]{1,32}-)?Authorization\s*:\s*)(?!["'])(?!\[REDACTED\](?=$|[\s&"',;\r\n\]})])|(?:Bearer|Basic|Token)\s+\[REDACTED\](?=$|[\s&"',;\r\n\]})]))([^\s\r\n"'](?:[\w-]+="[^"\r\n]*"|[^\r\n"'])*)/gi;

/** 匹配未加外层引号的 `Authorization=` 查询参数或环境变量凭据。 */
export const AUTH_UNQUOTED_EQ_RE =
  /((?<![a-z0-9_-])(?:[a-z0-9_-]{1,32}-)?Authorization\s*=\s*)(?!["'])(?!\[REDACTED\](?=$|[\s&"',;\r\n\]})])|(?:Bearer|Basic|Token)\s+\[REDACTED\](?=$|[\s&"',;\r\n\]})]))([^\s&"',;\r\n]+)/gi;

/** 匹配裸 Bearer 令牌片段。 */
export const BEARER_SECRET_RE =
  /\b(Bearer\s+)(?!\[REDACTED\])([A-Za-z0-9._~+/=-]+)/gi;

/** 严格按 RFC 3986 authority userinfo 字符集匹配 URL 内嵌单令牌或用户名密码凭据，严禁跨引号/逗号/全角标点误伤。 */
export const URL_CREDENTIAL_RE =
  /(\b[a-z][a-z0-9+.-]*:\/\/)(?!\[REDACTED\]@)([A-Za-z0-9._~%!$&()*+=-]+(?::[A-Za-z0-9._~%!$&()*+=-]+)?)(@)(?=[A-Za-z0-9[])/gi;

/** 匹配内联花括号 JSON 凭据块（`(?<![a-z0-9_-])` 单点锚定 + 有界前后缀，彻底消除连字符词根 $O(N^3)$ 回溯）。 */
export const INLINE_SECRET_JSON_RE =
  /(["']?(?<![a-z0-9_-])[a-z0-9_-]{0,48}?(?:token|cookie|password|passwd|secret|sauth|session|credential|api[-_]?key|private[-_]?key|signing[-_]?key|access[-_]?key|secret[-_]?key|client[-_]?secret|jwt|auth[-_]?token)[a-z0-9_-]{0,48}(?![a-z0-9_-])["']?\s*[=:]\s*)\{[^{}\r\n]*(?:\{[^{}\r\n]*\}[^{}\r\n]*)*\}/gi;

/** 匹配引号包裹的多段/含转义内联凭据值（如 `{"cookie":"sid=1; uid=2"}`、`{"sauth":"{\"sessionid\":\"...\"}"}`）。 */
export const INLINE_SECRET_QUOTED_RE =
  /(["']?(?<![a-z0-9_-])[a-z0-9_-]{0,48}?(?:token|cookie|password|passwd|secret|sauth|session|credential|api[-_]?key|private[-_]?key|signing[-_]?key|access[-_]?key|secret[-_]?key|client[-_]?secret|jwt|auth[-_]?token)[a-z0-9_-]{0,48}(?![a-z0-9_-])["']?\s*[=:]\s*)(["'])(?!\[REDACTED\]\2)(?:\\.|(?!\2)[^\r\n\\])+\2/gi;

/** 匹配 URL 查询串、未闭合引号或环境变量文本中的内联凭据（支持下划线/连字符前后缀且零灾难回溯）。 */
export const INLINE_SECRET_TEXT_RE =
  /(["']?(?<![a-z0-9_-])[a-z0-9_-]{0,48}?(?:token|cookie|password|passwd|secret|sauth|session|credential|api[-_]?key|private[-_]?key|signing[-_]?key|access[-_]?key|secret[-_]?key|client[-_]?secret|jwt|auth[-_]?token)[a-z0-9_-]{0,48}(?![a-z0-9_-])["']?\s*[=:]\s*["']?)(?!\s*["']?\[REDACTED\])([^\s&"',;\r\n}]+)/gi;

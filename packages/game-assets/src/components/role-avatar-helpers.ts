/** @file 角色头像安全地址白名单校验与 Unicode 安全首字提取辅助函数。 */

/** 允许渲染的本地打包静态图片路径（禁止目录穿越与未知扩展名）。 */
const LOCAL_AVATAR_ASSET_PATTERN =
  /^\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:png|webp|jpe?g|avif)$/i;

/** 允许渲染的受限本地头像缓存协议地址（64 位小写 SHA-256）。 */
const LOCAL_AVATAR_PROTOCOL_PATTERN =
  /^http:\/\/avatar\.localhost\/[0-9a-f]{64}\.(?:png|jpg|webp)$/;

/**
 * 提取角色名称的 Unicode 安全首字符，用于旧快照或图片加载失败时的首字印章兜底。
 * @param name 角色名称，可能为空或包含代理对扩展汉字。
 * @returns 去除首尾空白后的首个完整字符；为空时兜底为「阴」。
 */
export function extractRoleInitial(name?: string | null): string {
  const trimmed = typeof name === "string" ? name.trim() : "";
  return Array.from(trimmed)[0] || "阴";
}

/**
 * 校验并规范化角色头像地址，仅放行本地打包资产与受限本地头像协议。
 * 严格拒绝外部 http(s) 链接、javascript 协议、data:image/svg+xml 及任何目录穿越路径。
 * @param raw 原始头像地址。
 * @returns 通过白名单校验的安全地址；不合规或为空时返回 null。
 */
export function resolveSafeRoleAvatarUrl(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (
    LOCAL_AVATAR_ASSET_PATTERN.test(trimmed) ||
    LOCAL_AVATAR_PROTOCOL_PATTERN.test(trimmed)
  ) {
    return trimmed;
  }
  return null;
}

/**
 * 校验头像框本地静态资产路径，仅放行 `/assets/` 下的位图文件。
 * @param raw 原始头像框地址。
 * @returns 通过白名单校验的本地头像框地址；无效时返回 null。
 */
export function resolveSafeRoleFrameUrl(raw?: string | null): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return LOCAL_AVATAR_ASSET_PATTERN.test(trimmed) ? trimmed : null;
}

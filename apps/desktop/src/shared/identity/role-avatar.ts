/** @file 提供角色头像安全地址校验、本地头像框图鉴映射与 Unicode 安全首字提取。 */
import frameIds from 'virtual:frame-ids';
import type { AccountSnapshot } from '../types/account-types';

/** 角色头像与头像框字段的最小输入子集，便于跨页面与历史快照复用。 */
export type RoleAvatarFields = Pick<
  AccountSnapshot,
  'avatar_url' | 'avatar_frame_id' | 'avatar_frame_item_id'
>;

/** 允许渲染的本地打包静态图片路径（禁止目录穿越与未知扩展名）。 */
const LOCAL_AVATAR_ASSET_PATTERN = /^\/assets\/(?:[\w-]+\/)*[\w-]+\.(?:png|webp|jpe?g|avif)$/i;

/** 允许渲染的 Rust 受限本地头像缓存协议地址（Windows WebView2 映射，64 位小写 SHA-256）。 */
const LOCAL_AVATAR_PROTOCOL_PATTERN =
  /^http:\/\/avatar\.localhost\/[0-9a-f]{64}\.(?:png|jpg|webp)$/;

/** 本地已核实存在图片资源的头像框编号集合，避免为未知编号发出无效请求。 */
const KNOWN_FRAME_IDS: ReadonlySet<string> = new Set(frameIds);

/**
 * 将可选正整数编号规范化为十进制字符串，过滤空值、零、负数与非安全整数。
 * @param value 原始头像框配置编号或外观道具编号。
 * @returns 合法正整数编号字符串；无效时返回 null。
 */
function normalizePositiveIntId(value?: number | null): string | null {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value <= 0) return null;
  return String(value);
}

/**
 * 提取角色名称的 Unicode 安全首字符，用于旧快照或图片加载失败时的首字印章兜底。
 * @param name 角色名称，可能为空或包含代理对扩展汉字。
 * @returns 去除首尾空白后的首个完整字符；为空时兜底为「阴」。
 */
export function extractRoleInitial(name?: string | null): string {
  const trimmed = typeof name === 'string' ? name.trim() : '';
  return Array.from(trimmed)[0] || '阴';
}

/**
 * 校验并规范化角色头像地址，仅放行本地打包资产与受限本地头像协议。
 * 严格拒绝外部 http(s) 链接、javascript 协议、data:image/svg+xml 及任何目录穿越路径。
 * @param raw 原始头像地址。
 * @returns 通过白名单校验的安全地址；不合规或为空时返回 null。
 */
export function resolveSafeRoleAvatarUrl(raw?: string | null): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (LOCAL_AVATAR_ASSET_PATTERN.test(trimmed) || LOCAL_AVATAR_PROTOCOL_PATTERN.test(trimmed)) {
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
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return LOCAL_AVATAR_ASSET_PATTERN.test(trimmed) ? trimmed : null;
}

/**
 * 按本地外观图鉴映射角色当前佩戴的头像框图片路径。
 * 优先匹配 `avatar_frame_item_id`（高段外观道具编号），未命中再匹配 `avatar_frame_id`（低段默认/经典配置编号）。
 * @param source 包含头像框编号字段的快照或子集对象。
 * @returns 命中本地图鉴的 `/assets/cosmetics/frame-{id}.png`；未佩戴或未命中返回 null。
 */
export function resolveRoleAvatarFrameUrl(
  source?: Pick<AccountSnapshot, 'avatar_frame_id' | 'avatar_frame_item_id'> | null,
): string | null {
  if (!source) return null;
  const itemId = normalizePositiveIntId(source.avatar_frame_item_id);
  if (itemId && KNOWN_FRAME_IDS.has(itemId)) {
    return `/assets/cosmetics/frame-${itemId}.png`;
  }
  const frameId = normalizePositiveIntId(source.avatar_frame_id);
  if (frameId && KNOWN_FRAME_IDS.has(frameId)) {
    return `/assets/cosmetics/frame-${frameId}.png`;
  }
  return null;
}

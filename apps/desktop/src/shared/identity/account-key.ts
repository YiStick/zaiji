/** @file 稳定账号身份键的单一可信源：统一拼装 `server_id:short_id` 及本地缓存回退键。 */
import type { AccountSnapshot } from '../types/account-types';

/** 具备可选区服与角色编号的身份载体，兼容账号快照与已核对角色身份。 */
export type AccountIdentityLike = Pick<AccountSnapshot, 'server_id' | 'short_id'>;

/** 支持名称回退的缓存身份载体，供离线缓存或匿名测试快照隔离使用。 */
export type CacheAccountKeySource = Pick<AccountSnapshot, 'server_id' | 'short_id' | 'name'>;

/** 缓存回退键可选配置，用于统一或保留不同功能模块的占位语义。 */
export interface CacheAccountKeyOptions {
  /** 快照为空时的占位键，默认 `'none'`。 */
  readonly emptyKey?: string;
  /** 仅有角色名时的回退前缀，默认 `'name:'`。 */
  readonly namePrefix?: string;
  /** 既无编号也无名称时的兜底键，默认 `'anonymous'`。 */
  readonly anonymousKey?: string;
}

/**
 * 使用区服编号和角色编号拼装稳定账号键（`server_id:short_id`）；任一缺失或为空白时返回 `null`。
 * @param serverId 区服编号（数字或非空字符串）。
 * @param shortId 角色编号（数字或非空字符串）。
 * @returns 稳定账号键；无法唯一确认角色时返回 `null`。
 */
export function buildAccountKey(
  serverId: number | string | null | undefined,
  shortId: number | string | null | undefined,
): string | null {
  if (serverId == null || shortId == null) return null;
  /** normalizedServer 与 normalizedShort 去除首尾空白，避免仅空格的脏值被当作有效身份。 */
  const normalizedServer = String(serverId).trim();
  const normalizedShort = String(shortId).trim();
  if (!normalizedServer || !normalizedShort) return null;
  return `${normalizedServer}:${normalizedShort}`;
}

/**
 * 校验外部或持久存储中的稳定账号键是否严格符合 `server_id:short_id` 格式。
 * @param value 待校验的未知输入。
 * @returns 合法非空稳定账号键时返回 true，其余空值、控制字符或格式错误均返回 false。
 */
export function isValidAccountKey(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 128) return false;
  for (let index = 0; index < value.length; index += 1) {
    /** code 拦截 ASCII 控制字符与 DEL，避免损坏设置文件。 */
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  /** parts 严格限定仅由单个冒号分隔的两段非空标识，且不含首尾空白。 */
  const parts = value.split(':');
  if (parts.length !== 2) return false;
  const [server, shortId] = parts;
  return (
    server.length > 0 &&
    shortId.length > 0 &&
    server.trim() === server &&
    shortId.trim() === shortId
  );
}

/**
 * 从账号快照或已核对角色提取稳定账号键；缺少区服或角色编号时返回 `null`，不得合并不同角色。
 * @param snapshot 待识别的账号快照或角色身份。
 * @returns `server_id:short_id` 稳定账号键，无法确认时返回 `null`。
 */
export function resolveSnapshotAccountKey(
  snapshot: AccountIdentityLike | null | undefined,
): string | null {
  if (!snapshot) return null;
  return buildAccountKey(snapshot.server_id, snapshot.short_id);
}

/**
 * 为本地缓存生成非空隔离键：优先复用 `server_id:short_id`，缺失完整编号时按单侧编号或角色名安全回退。
 * @param snapshot 当前角色快照。
 * @param options 可选占位键与名称回退前缀。
 * @returns 非空缓存隔离键字符串。
 */
export function resolveCacheAccountKey(
  snapshot: CacheAccountKeySource | null | undefined,
  options?: CacheAccountKeyOptions,
): string {
  /** 占位常量均保留默认值，调用方可按需覆写。 */
  const emptyKey = options?.emptyKey ?? 'none';
  const namePrefix = options?.namePrefix ?? 'name:';
  const anonymousKey = options?.anonymousKey ?? 'anonymous';
  if (!snapshot) return emptyKey;
  /** stableKey 优先采用标准 `server_id:short_id`，与档案及分析缓存保持同一口径。 */
  const stableKey = resolveSnapshotAccountKey(snapshot);
  if (stableKey) return stableKey;
  /** 仅存在单侧编号时仍保留可区分身份，避免把不同残缺快照混入同一缓存桶。 */
  const server = snapshot.server_id == null ? '' : String(snapshot.server_id).trim();
  const shortId = snapshot.short_id == null ? '' : String(snapshot.short_id).trim();
  if (server || shortId) return `${server}:${shortId}`;
  const trimmedName = snapshot.name?.trim();
  if (trimmedName) return `${namePrefix}${trimmedName}`;
  return anonymousKey;
}

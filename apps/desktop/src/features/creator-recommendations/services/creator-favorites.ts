/** @file 博主收藏状态的本地持久化服务，带安全降级、内存缓存与测试清理入口。 */

/** 收藏博主 ID 列表在 localStorage 中的持久化键名。 */
export const CREATOR_FAVORITES_STORAGE_KEY = 'yys-helper:creator-recommendations:favorites:v1';

/** 进程内收藏缓存，首次读取后避免重复反序列化，并在存储不可用时提供会话内降级。 */
let cachedFavorites: Set<string> | null = null;

/**
 * 安全获取浏览器 localStorage 实例。
 * @returns 可用的 Storage 对象；在无 DOM 环境或受限上下文下返回 null。
 */
function resolveStorage(): Storage | null {
  try {
    /** storage 通过全局对象读取，避免在非浏览器运行环境下抛出引用异常。 */
    const storage = globalThis.localStorage;
    return storage ?? null;
  } catch {
    return null;
  }
}

/**
 * 解析并清洗存储中的 JSON 字符串，仅保留非空字符串 ID。
 * @param raw localStorage 读取到的原始字符串或 null。
 * @returns 清洗去重后的博主 ID 集合；格式损坏时安全回退为空集合。
 */
function parseStoredFavorites(raw: string | null): Set<string> {
  if (!raw) return new Set();
  try {
    /** parsed 保持 unknown 边界，校验为数组后再逐项筛选合法非空字符串。 */
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return new Set();
    const valid = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string') {
        const normalized = item.trim();
        if (normalized) valid.add(normalized);
      }
    }
    return valid;
  } catch {
    return new Set();
  }
}

/**
 * 确保内存缓存已初始化，必要时从 localStorage 恢复一次。
 * @returns 内部持有的收藏集合引用。
 */
function ensureLoaded(): Set<string> {
  if (cachedFavorites !== null) return cachedFavorites;
  /** storage 不可用或读取抛错时安全降级为空内存集合，不中断页面交互。 */
  const storage = resolveStorage();
  if (!storage) {
    cachedFavorites = new Set();
    return cachedFavorites;
  }
  try {
    cachedFavorites = parseStoredFavorites(storage.getItem(CREATOR_FAVORITES_STORAGE_KEY));
  } catch {
    cachedFavorites = new Set();
  }
  return cachedFavorites;
}

/**
 * 将当前收藏集合写入 localStorage；写入失败时静默降级为仅内存生效。
 * @param ids 待持久化的收藏博主 ID 集合。
 * @returns 无返回值。
 */
function persistFavorites(ids: ReadonlySet<string>): void {
  /** storage 不可用或配额溢出时保留内存缓存，避免影响当前会话操作。 */
  const storage = resolveStorage();
  if (!storage) return;
  try {
    storage.setItem(CREATOR_FAVORITES_STORAGE_KEY, JSON.stringify([...ids]));
  } catch {
    /* 降级为仅保留内存缓存，避免受限浏览器或配额不足导致收藏交互报错。 */
  }
}

/**
 * 读取当前已收藏的博主 ID 集合副本。
 * @returns 新的 Set 副本，防止调用方直接修改内部缓存。
 */
export function loadCreatorFavorites(): Set<string> {
  return new Set(ensureLoaded());
}

/**
 * 覆盖保存收藏的博主 ID 集合并同步写入本地存储。
 * @param ids 新的收藏博主 ID 可迭代对象。
 * @returns 规范化去重后的最新收藏集合副本。
 */
export function saveCreatorFavorites(ids: Iterable<string>): Set<string> {
  /** next 过滤空白字符串并自动去重。 */
  const next = new Set<string>();
  for (const id of ids) {
    const normalized = id.trim();
    if (normalized) next.add(normalized);
  }
  cachedFavorites = next;
  persistFavorites(next);
  return new Set(next);
}

/**
 * 切换指定博主的收藏状态并持久化。
 * @param creatorId 博主唯一标识。
 * @returns 切换后的最新收藏集合副本。
 */
export function toggleCreatorFavorite(creatorId: string): Set<string> {
  /** normalized 忽略纯空白标识，防止写入脏数据。 */
  const normalized = creatorId.trim();
  const current = ensureLoaded();
  if (!normalized) return new Set(current);
  if (current.has(normalized)) current.delete(normalized);
  else current.add(normalized);
  persistFavorites(current);
  return new Set(current);
}

/**
 * 检查指定博主当前是否已被收藏。
 * @param creatorId 博主唯一标识。
 * @returns 是否位于收藏集合中。
 */
export function isCreatorFavorite(creatorId: string): boolean {
  return ensureLoaded().has(creatorId.trim());
}

/**
 * 清空内存缓存并移除本地存储中的收藏记录，供测试隔离或重置使用。
 * @returns 无返回值。
 */
export function clearCreatorFavorites(): void {
  cachedFavorites = null;
  const storage = resolveStorage();
  if (!storage) return;
  try {
    storage.removeItem(CREATOR_FAVORITES_STORAGE_KEY);
  } catch {
    /* 存储不可写时内存缓存已重置，不向外抛出异常。 */
  }
}

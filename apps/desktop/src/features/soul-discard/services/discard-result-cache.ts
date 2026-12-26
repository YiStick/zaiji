/** @file 缓存 +15 满级御魂整理结果（内存即时命中 + 防抖 localStorage 持久化），避免点击阻塞主线程。 */
import type { RuleAnalysisSummary, RuleEvaluationRow } from '../model/rule-preset-engine';
import { defaultRuleDiscardFilters } from '../model/rule-preset-filter';
import type { RuleDiscardFilters } from '../model/rule-preset-filter';
export {
  buildDiscardAccountKey,
  buildDiscardPresetSignature,
  buildDiscardSnapshotMeta,
  formatDiscardAnalyzedTime,
} from '../model/discard-cache-meta';
export type { DiscardSnapshotMeta } from '../model/discard-cache-meta';

/** localStorage 持久化键名、结构版本、最大保留账号数、内存 LRU 上限与交互态防抖落盘间隔（毫秒）。 */
const storageKey = 'zaiji-soul-discard-cache-v1';
const cacheVersion = 1;
const maxPersistedAccounts = 3;
const maxMemoryAccounts = 5;
const persistDebounceMs = 300;

/** 按账号保存的完整 +15 满级整理缓存条目。 */
export interface DiscardResultCacheEntry {
  readonly version: 1;
  readonly accountKey: string;
  readonly capturedAt: string;
  readonly snapshotSignature: string;
  readonly presetId: string;
  readonly presetName: string;
  readonly presetSignature: string;
  readonly analyzedAt: number;
  readonly rows: readonly RuleEvaluationRow[];
  readonly summary: RuleAnalysisSummary;
  readonly manualKeptIds: readonly string[];
  readonly selectedIds: readonly string[];
  readonly filters: RuleDiscardFilters;
}

/** 进程内内存缓存表：同会话切页与高频勾选零反序列化开销。 */
const memoryCache = new Map<string, DiscardResultCacheEntry>();
/** 待异步落盘的账号键集合与当前防抖定时器句柄。 */
const dirtyAccountKeys = new Set<string>();
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pageHideBound = false;

/** 注册一次页面隐藏兜底监听，确保窗口关闭前把未落盘的交互态写入 localStorage。 */
function ensurePageHideFlushBound(): void {
  if (
    pageHideBound ||
    typeof window === 'undefined' ||
    typeof window.addEventListener !== 'function'
  )
    return;
  pageHideBound = true;
  window.addEventListener('pagehide', flushDiscardResultCache);
}

/** 校验单条缓存对象是否具备核心结构字段，防止损坏存储污染界面。 */
function isValidEntry(value: unknown): value is DiscardResultCacheEntry {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<DiscardResultCacheEntry>;
  return (
    item.version === cacheVersion &&
    typeof item.accountKey === 'string' &&
    typeof item.capturedAt === 'string' &&
    typeof item.snapshotSignature === 'string' &&
    typeof item.presetSignature === 'string' &&
    typeof item.analyzedAt === 'number' &&
    Array.isArray(item.rows) &&
    Boolean(item.summary) &&
    typeof item.summary === 'object' &&
    Array.isArray(item.manualKeptIds) &&
    Array.isArray(item.selectedIds)
  );
}

/** 从 localStorage 读取全部持久化条目，环境不可用或数据损坏时返回空表。 */
function readPersistedMap(): Record<string, DiscardResultCacheEntry> {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, DiscardResultCacheEntry> = {};
    for (const [key, item] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidEntry(item)) {
        result[key] = { ...item, filters: { ...defaultRuleDiscardFilters, ...item.filters } };
      }
    }
    return result;
  } catch {
    return {};
  }
}

/** 仅保留需要展示与统计复核的行（跳过已达标保留的明细），大幅降低 localStorage 体积。 */
function compactEntryForStorage(entry: DiscardResultCacheEntry): DiscardResultCacheEntry {
  return {
    ...entry,
    rows: entry.rows.filter((row) => row.status === 'candidate' || row.status === 'needs-data'),
  };
}
/** 将多账号缓存表按最近分析时间截断并持久化至 localStorage，超出配额时安全降级。 */
function writePersistedMap(entries: Record<string, DiscardResultCacheEntry>): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const sorted = Object.values(entries)
      .sort((a, b) => b.analyzedAt - a.analyzedAt)
      .slice(0, maxPersistedAccounts);
    const next: Record<string, DiscardResultCacheEntry> = {};
    for (const item of sorted) next[item.accountKey] = compactEntryForStorage(item);
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    /* localStorage 不可用或配额不足时保留内存缓存即可。 */
  }
}
/** 立即将待落盘的交互态变更合并写入 localStorage，并清理防抖定时器。@returns 无返回值。 */
export function flushDiscardResultCache(): void {
  if (persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  if (dirtyAccountKeys.size === 0) return;
  const persisted = readPersistedMap();
  for (const key of dirtyAccountKeys) {
    const latest = memoryCache.get(key);
    if (latest) persisted[key] = latest;
  }
  dirtyAccountKeys.clear();
  writePersistedMap(persisted);
}

/** 写入或刷新内存 LRU 缓存（最多保留最近访问的 5 个账号，淘汰前自动刷盘未持久化脏键）。 */
function setMemoryEntry(accountKey: string, entry: DiscardResultCacheEntry): void {
  memoryCache.delete(accountKey);
  memoryCache.set(accountKey, entry);
  while (memoryCache.size > maxMemoryAccounts) {
    const oldest = memoryCache.keys().next().value;
    if (oldest === undefined) break;
    if (dirtyAccountKeys.has(oldest)) flushDiscardResultCache();
    memoryCache.delete(oldest);
  }
}

/** 读取指定账号上一次的满级整理缓存（优先命中内存并刷新 LRU，其次恢复 localStorage）。 */
export function readDiscardResultCache(accountKey: string): DiscardResultCacheEntry | null {
  if (!accountKey || accountKey === 'none') return null;
  const mem = memoryCache.get(accountKey);
  if (mem) {
    setMemoryEntry(accountKey, mem);
    return mem;
  }
  const persisted = readPersistedMap()[accountKey];
  if (!persisted) return null;
  setMemoryEntry(accountKey, persisted);
  return persisted;
}

/** 写入指定账号的满级整理缓存，立即刷新内存并持久化至 localStorage（分析完成时调用）。 */
export function writeDiscardResultCache(entry: DiscardResultCacheEntry): void {
  if (!entry.accountKey || entry.accountKey === 'none') return;
  setMemoryEntry(entry.accountKey, entry);
  dirtyAccountKeys.delete(entry.accountKey);
  const persisted = readPersistedMap();
  persisted[entry.accountKey] = entry;
  writePersistedMap(persisted);
}

/**
 * 同步更新交互态缓存：内存立即生效确保切页无丢失，localStorage 采用防抖合并落盘避免勾选阻塞主线程。
 * @param accountKey 稳定账号键。
 * @param patch 需要刷新的交互状态片段。
 */
export function updateDiscardResultCacheState(
  accountKey: string,
  patch: {
    readonly manualKeptIds: readonly string[];
    readonly selectedIds: readonly string[];
    readonly filters: RuleDiscardFilters;
  },
): void {
  const existing = readDiscardResultCache(accountKey);
  if (!existing) return;
  setMemoryEntry(accountKey, {
    ...existing,
    manualKeptIds: [...patch.manualKeptIds],
    selectedIds: [...patch.selectedIds],
    filters: { ...patch.filters },
  });
  dirtyAccountKeys.add(accountKey);
  ensurePageHideFlushBound();
  if (persistTimer !== null) clearTimeout(persistTimer);
  persistTimer = setTimeout(flushDiscardResultCache, persistDebounceMs);
}

/** 清空指定账号或全部满级整理结果缓存（供测试隔离或用户重置使用）。 */
export function clearDiscardResultCache(accountKey?: string): void {
  if (!accountKey) {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    dirtyAccountKeys.clear();
    memoryCache.clear();
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(storageKey);
    } catch {
      /* 忽略环境存储异常。 */
    }
    return;
  }
  dirtyAccountKeys.delete(accountKey);
  if (dirtyAccountKeys.size === 0 && persistTimer !== null) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  memoryCache.delete(accountKey);
  const persisted = readPersistedMap();
  delete persisted[accountKey];
  writePersistedMap(persisted);
}

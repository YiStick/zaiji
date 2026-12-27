/** @file 本地阵容库读写同构校验、JSON 导入解析与不可自愈损坏记录原位隔离诊断（零静默删档 + 原始 JSON 安全导出）。 */
import type { LineupDocument } from '../model/lineup-types';
import { sanitizeLineupDocument, validateLineupDocumentIssue } from './lineup-document-validator';

/** 本地存储中无法通过结构校验的已隔离损坏阵容诊断条目（原记录保留在存储层不被静默删除）。 */
export interface CorruptedLineupEntry {
  readonly index: number;
  readonly rawId: string | null;
  readonly reason: string;
  readonly rawEntry: unknown;
}

/** 稳定冻结空切片单例：保证 0 坏档正常路径下 `useSyncExternalStore` 快照零引用抖动。 */
const EMPTY_CORRUPTED: readonly CorruptedLineupEntry[] = Object.freeze([]);
let isolatedCorruptedLineups: readonly CorruptedLineupEntry[] = EMPTY_CORRUPTED;
const corruptedListeners = new Set<() => void>();

/** 更新已隔离坏档快照并在引用实际变更时通知订阅者。 */
function publishCorruptedLineups(next: readonly CorruptedLineupEntry[]): void {
  const normalized = next.length === 0 ? EMPTY_CORRUPTED : next;
  if (Object.is(isolatedCorruptedLineups, normalized)) return;
  isolatedCorruptedLineups = normalized;
  for (const listener of corruptedListeners) listener();
}

/** 读取最近一次 `loadLineupLibrary()` 检出的已隔离损坏阵容记录列表。 */
export function getCorruptedLineups(): readonly CorruptedLineupEntry[] {
  return isolatedCorruptedLineups;
}

/** 提取当前已隔离的原始损坏记录数组，供 `saveLineupLibrary` 写盘时同键原位保留。 */
export function getRawCorruptedLineupEntries(): readonly unknown[] {
  return isolatedCorruptedLineups.map((item) => item.rawEntry);
}

/** 订阅已隔离损坏阵容列表变更（供 React `useSyncExternalStore` 消费）。 */
export function subscribeCorruptedLineups(listener: () => void): () => void {
  corruptedListeners.add(listener);
  return () => corruptedListeners.delete(listener);
}

/** 清空当前内存中的已隔离损坏阵容列表。 */
export function resetCorruptedLineups(): void {
  publishCorruptedLineups(EMPTY_CORRUPTED);
}

/** 记录顶层 JSON 解析失败或结构缺失 `documents` 数组的损坏快照。 */
export function recordTopLevelCorruptedLineupStore(reason: string, rawEntry: unknown): void {
  publishCorruptedLineups([{ index: -1, rawId: null, reason, rawEntry }]);
}

/** 将当前已隔离的损坏阵容安全序列化为原始 JSON 备份文本（防循环引用与 `BigInt` 序列化崩溃）。 */
export function exportCorruptedLineupsJson(): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      corruptedCount: isolatedCorruptedLineups.length,
      entries: isolatedCorruptedLineups,
    },
    (_key, val: unknown) => {
      if (typeof val === 'bigint') return `${val.toString()}n`;
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      return val;
    },
    2,
  );
}

/** 触发浏览器端下载当前已隔离的原始损坏阵容 JSON 备份文件。 */
export function downloadCorruptedLineupsBackup(): void {
  const blob = new Blob([exportCorruptedLineupsJson()], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `zaiji-corrupted-lineups-${Date.now()}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** 读后对 `documents` 及历史已隔离 `corruptedDocuments`（含非数组损坏值）统一执行同构校验分流。 */
export function partitionLoadedLineupDocuments(
  rawDocuments: readonly unknown[],
  preservedCorrupted?: unknown,
): LineupDocument[] {
  const preservedList =
    preservedCorrupted === undefined
      ? []
      : Array.isArray(preservedCorrupted)
        ? preservedCorrupted
        : [preservedCorrupted];
  const combined = preservedList.length > 0 ? [...rawDocuments, ...preservedList] : rawDocuments;
  const valid: LineupDocument[] = [];
  const seenIds = new Set<string>();
  const corrupted: CorruptedLineupEntry[] = [];
  for (let index = 0; index < combined.length; index += 1) {
    const entry = combined[index];
    const clean = sanitizeLineupDocument(entry);
    if (clean) {
      if (!seenIds.has(clean.id)) {
        seenIds.add(clean.id);
        valid.push(clean);
      }
      continue;
    }
    const rec =
      entry && typeof entry === 'object' && !Array.isArray(entry)
        ? (entry as Record<string, unknown>)
        : null;
    const rawId = typeof rec?.id === 'string' && rec.id.trim() ? rec.id : null;
    const reason = validateLineupDocumentIssue(entry) ?? '阵容文档结构损坏';
    corrupted.push({ index, rawId, reason, rawEntry: entry });
  }
  publishCorruptedLineups(corrupted);
  return valid;
}

/** 从 JSON 文本严格解析单套或多套阵容文档（存在任何损坏文档直接报错拦截）。 */
export function parseImportedLineupJson(raw: string): readonly LineupDocument[] {
  const parsed: unknown = JSON.parse(raw);
  const parseList = (list: readonly unknown[], msg: string) => {
    if (list.length === 0) throw new Error(msg);
    const valid = list.map((item) => sanitizeLineupDocument(item));
    const badIdx = valid.findIndex((doc) => doc === null);
    if (badIdx >= 0) {
      throw new Error(
        `${msg}（第 ${badIdx + 1} 项：${validateLineupDocumentIssue(list[badIdx])}）`,
      );
    }
    return valid as LineupDocument[];
  };
  if (Array.isArray(parsed)) return parseList(parsed, '导入数组中未找到合法的阵容文档');
  if (parsed && typeof parsed === 'object') {
    const container = parsed as Record<string, unknown>;
    if (Array.isArray(container.documents)) {
      return parseList(container.documents, '导入文件中不包含有效的阵容文档');
    }
    const single = sanitizeLineupDocument(parsed);
    if (single) return [single];
  }
  throw new Error('JSON 结构不符合崽记阵容导入格式');
}

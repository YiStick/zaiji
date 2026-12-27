/** @file 负责本地阵容库的 localStorage 持久化（读写同构校验、坏档原位隔离、CRUD、导入导出）及御魂计算器跨页交接。 */
import {
  LINEUP_HANDOFF_STORAGE_KEY,
  clearLineupHandoff,
  publishLineupHandoff,
  readLineupHandoff,
} from '../../soul-calculator/handoff';
import type { LineupHandoffPayload } from '../../soul-calculator/handoff';
import { createBuiltinLineupDocuments } from '../data/lineup-builtins';
import type { LineupDocument, ShikigamiSlotConfig } from '../model/lineup-types';
import { updateTargetedDocumentSlot } from '../utils/lineup-mutations';
import { sanitizeLineupDocument } from './lineup-document-validator';
import {
  downloadCorruptedLineupsBackup,
  exportCorruptedLineupsJson,
  getCorruptedLineups,
  getRawCorruptedLineupEntries,
  parseImportedLineupJson,
  partitionLoadedLineupDocuments,
  recordTopLevelCorruptedLineupStore,
  resetCorruptedLineups,
  subscribeCorruptedLineups,
} from './lineup-storage-diagnostics';
import type { CorruptedLineupEntry } from './lineup-storage-diagnostics';

export {
  downloadCorruptedLineupsBackup,
  exportCorruptedLineupsJson,
  getCorruptedLineups,
  subscribeCorruptedLineups,
};
export type { CorruptedLineupEntry };

/** 本地阵容库存储键、御魂计算器交接键与视图模式持久化键。 */
export const LINEUP_LIBRARY_STORAGE_KEY = 'zaiji-lineup-configurations-v1';
export const SOUL_CALCULATOR_HANDOFF_KEY = LINEUP_HANDOFF_STORAGE_KEY;
export const LINEUP_VIEW_MODE_STORAGE_KEY = 'zaiji-lineup-view-mode-v1';

/** 本地阵容库存储结构。 */
export interface LineupLibraryStore {
  readonly version: 1;
  readonly activeDocId: string;
  readonly documents: readonly LineupDocument[];
}

/** 创建默认内置阵容库。 */
export function createDefaultLineupLibrary(): LineupLibraryStore {
  const documents = createBuiltinLineupDocuments();
  return { version: 1, activeDocId: documents[0].id, documents };
}

/** 从 localStorage 读取本地阵容库；原位隔离损坏记录供用户诊断导出。 */
export function loadLineupLibrary(): LineupLibraryStore {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(LINEUP_LIBRARY_STORAGE_KEY);
    if (!raw) return (resetCorruptedLineups(), createDefaultLineupLibrary());
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return (
        recordTopLevelCorruptedLineupStore('本地阵容库顶层不是对象', parsed),
        createDefaultLineupLibrary()
      );
    }
    const store = parsed as Record<string, unknown>;
    if (!Array.isArray(store.documents)) {
      return (
        recordTopLevelCorruptedLineupStore('本地阵容库缺少 documents 数组', parsed),
        createDefaultLineupLibrary()
      );
    }
    const documents = partitionLoadedLineupDocuments(store.documents, store.corruptedDocuments);
    if (documents.length === 0) return createDefaultLineupLibrary();
    const activeDocId =
      typeof store.activeDocId === 'string' && documents.some((d) => d.id === store.activeDocId)
        ? store.activeDocId
        : documents[0].id;
    return { version: 1, activeDocId, documents };
  } catch {
    if (raw !== null) recordTopLevelCorruptedLineupStore('本地阵容库 JSON 解析失败', raw);
    return createDefaultLineupLibrary();
  }
}

/** 写前执行与读盘 100% 同构的 `sanitizeLineupDocument` 强验，并原位携带已隔离坏档防止静默覆盖抹除。 */
export function saveLineupLibrary(store: LineupLibraryStore): boolean {
  try {
    if (!Array.isArray(store.documents) || store.documents.length === 0) return false;
    const cleanDocs: LineupDocument[] = [];
    for (const item of store.documents) {
      const clean = sanitizeLineupDocument(item);
      if (!clean) return false;
      cleanDocs.push(clean);
    }
    const activeDocId = cleanDocs.some((d) => d.id === store.activeDocId)
      ? store.activeDocId
      : cleanDocs[0].id;
    const rawCorrupted = getRawCorruptedLineupEntries();
    localStorage.setItem(
      LINEUP_LIBRARY_STORAGE_KEY,
      JSON.stringify({
        version: 1 as const,
        activeDocId,
        documents: cleanDocs,
        ...(rawCorrupted.length > 0 ? { corruptedDocuments: rawCorrupted } : {}),
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** 新增或更新单套阵容并经同构校验后立即写盘；非法文档直接拦截不污染内存与磁盘。 */
export function upsertLineupDocument(
  store: LineupLibraryStore,
  doc: LineupDocument,
): LineupLibraryStore {
  const cleanDoc = sanitizeLineupDocument({ ...doc, updatedAt: new Date().toISOString() });
  if (!cleanDoc) return store;
  const exists = store.documents.some((item) => item.id === cleanDoc.id);
  const documents = exists
    ? store.documents.map((item) => (item.id === cleanDoc.id ? cleanDoc : item))
    : [cleanDoc, ...store.documents];
  const next: LineupLibraryStore = { version: 1, activeDocId: cleanDoc.id, documents };
  saveLineupLibrary(next);
  return next;
}

/** 按精确 `(docId, variantId, slotId)` 更新阵容库中的指定槽位，经同构校验通过后写盘。 */
export function updateSlotInStoredLibrary(
  store: LineupLibraryStore,
  docId: string,
  variantId: string,
  slotId: string,
  updater: (slot: ShikigamiSlotConfig) => ShikigamiSlotConfig,
): LineupLibraryStore {
  const updated = updateTargetedDocumentSlot(store.documents, docId, variantId, slotId, updater);
  const cleanUpdated = updated ? sanitizeLineupDocument(updated) : null;
  if (!cleanUpdated) return store;
  const next: LineupLibraryStore = {
    ...store,
    documents: store.documents.map((doc) => (doc.id === docId ? cleanUpdated : doc)),
  };
  saveLineupLibrary(next);
  return next;
}

/** 删除指定阵容并自动切换激活项。 */
export function deleteLineupDocument(store: LineupLibraryStore, docId: string): LineupLibraryStore {
  const remaining = store.documents.filter((item) => item.id !== docId);
  const documents = remaining.length > 0 ? remaining : createBuiltinLineupDocuments();
  const activeDocId =
    store.activeDocId === docId || !documents.some((d) => d.id === store.activeDocId)
      ? documents[0].id
      : store.activeDocId;
  const next: LineupLibraryStore = { version: 1, activeDocId, documents };
  saveLineupLibrary(next);
  return next;
}

/** 复制指定阵容为独立新文档并激活。 */
export function duplicateLineupDocument(
  store: LineupLibraryStore,
  docId: string,
): { readonly store: LineupLibraryStore; readonly duplicated: LineupDocument | null } {
  const source = store.documents.find((item) => item.id === docId);
  if (!source) return { store, duplicated: null };
  const now = new Date().toISOString();
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const cloned = sanitizeLineupDocument(source) ?? source;
  const variants = cloned.variants.map((variant, idx) => ({
    ...variant,
    id: `${variant.id}-copy-${suffix}-${idx}`,
  }));
  const activeIdx = Math.max(
    0,
    cloned.variants.findIndex((item) => item.id === cloned.activeVariantId),
  );
  const duplicated: LineupDocument = {
    ...cloned,
    id: `lineup-${suffix}`,
    title: `${source.title}（副本）`,
    starred: false,
    createdAt: now,
    updatedAt: now,
    activeVariantId: variants[activeIdx]?.id ?? variants[0].id,
    variants,
  };
  return { store: upsertLineupDocument(store, duplicated), duplicated };
}

/** 导出阵容列表为带版本头的 JSON 文本。 */
export function exportLineupLibraryJson(documents: readonly LineupDocument[]): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), documents }, null, 2);
}

/** 从 JSON 文本导入单套或多套阵容文档（存在任何损坏文档直接报错拦截）。 */
export function importLineupLibraryJson(raw: string): readonly LineupDocument[] {
  return parseImportedLineupJson(raw);
}

/** 将整队或单人配装请求发布到御魂计算器公开交接通道。 */
export function saveSoulCalculatorHandoff(payload: LineupHandoffPayload): void {
  publishLineupHandoff(payload);
}
export {
  clearLineupHandoff as clearSoulCalculatorHandoff,
  readLineupHandoff as readSoulCalculatorHandoff,
};

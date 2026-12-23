/**
 * @file 负责本地阵容库的 localStorage 持久化（CRUD、复制、JSON 导入导出）及御魂计算器跨页交接。
 */
import {
  LINEUP_HANDOFF_STORAGE_KEY,
  clearLineupHandoff,
  publishLineupHandoff,
  readLineupHandoff,
} from '../../soul-calculator/handoff';
import type { LineupHandoffPayload } from '../../soul-calculator/handoff';
import { createBuiltinLineupDocuments } from '../data/lineup-builtins';
import type { LineupDocument } from '../model/lineup-types';

/** 本地阵容库存储键。 */
export const LINEUP_LIBRARY_STORAGE_KEY = 'zaiji-lineup-configurations-v1';
/** 阵容配置发送至御魂计算器的跨页交接键（与 soul-calculator/handoff 统一）。 */
export const SOUL_CALCULATOR_HANDOFF_KEY = LINEUP_HANDOFF_STORAGE_KEY;
/** 工作台视图模式持久化键（studio 专业工作台 / immersive 沉浸一图流）。 */
export const LINEUP_VIEW_MODE_STORAGE_KEY = 'zaiji-lineup-view-mode-v1';

/** 本地阵容库存储结构。 */
export interface LineupLibraryStore {
  /** 存储结构版本号、当前激活文档编号与全部文档列表。 */
  readonly version: 1;
  readonly activeDocId: string;
  readonly documents: readonly LineupDocument[];
}

/** 校验对象是否为合法阵容文档。@param value 待校验数据。@returns 是否合法。 */
function isLineupDocument(value: unknown): value is LineupDocument {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    record.id.trim().length > 0 &&
    typeof record.title === 'string' &&
    Array.isArray(record.variants) &&
    record.variants.length > 0
  );
}

/** 创建默认内置阵容库。@returns 包含 2 套内置范例的初始库。 */
export function createDefaultLineupLibrary(): LineupLibraryStore {
  const documents = createBuiltinLineupDocuments();
  return { version: 1, activeDocId: documents[0].id, documents };
}

/** 从 localStorage 读取本地阵容库；首次使用或损坏时回退至内置范例库。@returns 本地阵容库状态。 */
export function loadLineupLibrary(): LineupLibraryStore {
  try {
    const raw = localStorage.getItem(LINEUP_LIBRARY_STORAGE_KEY);
    if (!raw) return createDefaultLineupLibrary();
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return createDefaultLineupLibrary();
    const store = parsed as Record<string, unknown>;
    if (!Array.isArray(store.documents)) return createDefaultLineupLibrary();
    const documents = store.documents.filter(isLineupDocument);
    if (documents.length === 0) return createDefaultLineupLibrary();
    const activeDocId =
      typeof store.activeDocId === 'string' && documents.some((d) => d.id === store.activeDocId)
        ? store.activeDocId
        : documents[0].id;
    return { version: 1, activeDocId, documents };
  } catch {
    return createDefaultLineupLibrary();
  }
}

/** 将本地阵容库持久化至 localStorage。@param store 阵容库状态。 */
export function saveLineupLibrary(store: LineupLibraryStore): void {
  localStorage.setItem(LINEUP_LIBRARY_STORAGE_KEY, JSON.stringify(store));
}

/** 新增或更新单套阵容并立即写盘。@param store 当前库。@param doc 目标阵容文档。@returns 更新后的库状态。 */
export function upsertLineupDocument(
  store: LineupLibraryStore,
  doc: LineupDocument,
): LineupLibraryStore {
  const updatedDoc: LineupDocument = { ...doc, updatedAt: new Date().toISOString() };
  const exists = store.documents.some((item) => item.id === doc.id);
  const documents = exists
    ? store.documents.map((item) => (item.id === doc.id ? updatedDoc : item))
    : [updatedDoc, ...store.documents];
  const next: LineupLibraryStore = { version: 1, activeDocId: updatedDoc.id, documents };
  saveLineupLibrary(next);
  return next;
}

/** 删除指定阵容并自动切换激活项。@param store 当前库。@param docId 待删除标识。@returns 更新后的库状态。 */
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

/** 复制指定阵容为独立新文档并激活。@param store 当前库。@param docId 源阵容标识。@returns 新库状态及新文档。 */
export function duplicateLineupDocument(
  store: LineupLibraryStore,
  docId: string,
): { readonly store: LineupLibraryStore; readonly duplicated: LineupDocument | null } {
  const source = store.documents.find((item) => item.id === docId);
  if (!source) return { store, duplicated: null };
  const now = new Date().toISOString();
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const cloned = JSON.parse(JSON.stringify(source)) as LineupDocument;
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
  const next = upsertLineupDocument(store, duplicated);
  return { store: next, duplicated };
}

/** 导出阵容列表为带版本头的 JSON 文本。@param documents 待导出阵容集合。@returns 美化 JSON 文本。 */
export function exportLineupLibraryJson(documents: readonly LineupDocument[]): string {
  return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), documents }, null, 2);
}

/** 从 JSON 文本导入单套或多套阵容文档。@param raw JSON 字符串。@returns 校验通过的文档列表。 */
export function importLineupLibraryJson(raw: string): readonly LineupDocument[] {
  const parsed: unknown = JSON.parse(raw);
  if (isLineupDocument(parsed)) return [parsed];
  if (Array.isArray(parsed)) {
    const valid = parsed.filter(isLineupDocument);
    if (valid.length === 0) throw new Error('导入数组中未找到合法的阵容文档');
    return valid;
  }
  if (parsed && typeof parsed === 'object') {
    const container = parsed as Record<string, unknown>;
    if (Array.isArray(container.documents)) {
      const valid = container.documents.filter(isLineupDocument);
      if (valid.length === 0) throw new Error('导入文件中不包含有效的阵容文档');
      return valid;
    }
  }
  throw new Error('JSON 结构不符合崽记阵容导入格式');
}

/** 将整队或单人配装请求发布到御魂计算器公开交接通道。@param payload 交接载荷。 */
export function saveSoulCalculatorHandoff(payload: LineupHandoffPayload): void {
  publishLineupHandoff(payload);
}

/** 读取当前待消费的御魂计算器交接请求。@returns 交接载荷或 null。 */
export function readSoulCalculatorHandoff(): LineupHandoffPayload | null {
  return readLineupHandoff();
}

/** 清理已消费的御魂计算器交接请求。 */
export function clearSoulCalculatorHandoff(): void {
  clearLineupHandoff();
}

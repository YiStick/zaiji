/**
 * @file 阵容配置工作台核心状态控制器：统一管理本地阵容库、多档位编辑、视图模式切换、规则体检与计算器交接。
 */
import { useCallback, useMemo, useState } from 'react';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import { buildSoulCalculatorHandoff } from '../model/lineup-bridge';
import { createEmptyLineupDocument } from '../model/lineup-constants';
import { evaluateLineupRules } from '../model/lineup-rules';
import type {
  LineupDocument,
  LineupVariant,
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
} from '../model/lineup-types';
import {
  deleteLineupDocument,
  duplicateLineupDocument,
  loadLineupLibrary,
  saveLineupLibrary,
  saveSoulCalculatorHandoff,
  updateSlotInStoredLibrary,
  upsertLineupDocument,
} from '../services/lineup-storage';
import type { LineupLibraryStore } from '../services/lineup-storage';
import { appendClonedVariant, mapActiveVariant, swapVariantSlots } from '../utils/lineup-mutations';
import { loadLineupViewMode, saveLineupViewMode } from '../utils/lineup-view-mode';
import type { LineupViewMode } from '../utils/lineup-view-mode';
import { useLineupToast } from './useLineupToast';

/** 控制器的初始化参数。 */
interface UseLineupWorkbenchOptions {
  /** 当前角色快照（可为空）与跨页导航回调。 */
  readonly snapshot: AccountSnapshot | null;
  readonly onOpenSection?: (section: string) => void;
}

/**
 * 组合本地阵容库持久化、当前文档/档位/槽位选中态、实时体检报告及所有编辑回调。
 * @param options 账号快照与跳转回调。
 * @returns 供专业工作台与沉浸一图流共享的完整状态与动作。
 */
export function useLineupWorkbench({ snapshot, onOpenSection }: UseLineupWorkbenchOptions) {
  /** store 为本地阵容库；selectedSlotId 为当前精调槽位；viewMode 区分模式 A/B。 */
  const [store, setStore] = useState<LineupLibraryStore>(() => loadLineupLibrary());
  const [selectedSlotId, setSelectedSlotId] = useState<string>('slot-1');
  const [viewMode, setViewModeState] = useState<LineupViewMode>(() => loadLineupViewMode());
  const { toast, showToast } = useLineupToast();

  const activeDoc = useMemo(
    () => store.documents.find((doc) => doc.id === store.activeDocId) ?? store.documents[0],
    [store],
  );
  const activeVariant = useMemo(
    () =>
      activeDoc.variants.find((variant) => variant.id === activeDoc.activeVariantId) ??
      activeDoc.variants[0],
    [activeDoc],
  );
  const ruleReport = useMemo(
    () =>
      evaluateLineupRules(activeVariant, { snapshot, totalVariants: activeDoc.variants.length }),
    [activeVariant, activeDoc.variants.length, snapshot],
  );

  const setViewMode = useCallback((nextMode: LineupViewMode) => {
    setViewModeState(nextMode);
    saveLineupViewMode(nextMode);
  }, []);

  const selectDocument = useCallback(
    (docId: string) => {
      setStore((prev) => {
        const next: LineupLibraryStore = { ...prev, activeDocId: docId };
        if (!saveLineupLibrary(next)) showToast('本地存储空间不足，切换状态仅在当前会话生效');
        return next;
      });
      setSelectedSlotId('slot-1');
    },
    [showToast],
  );
  const updateActiveDocument = useCallback((updater: (doc: LineupDocument) => LineupDocument) => {
    setStore((prev) =>
      upsertLineupDocument(
        prev,
        updater(prev.documents.find((doc) => doc.id === prev.activeDocId) ?? prev.documents[0]),
      ),
    );
  }, []);
  const updateDocumentSlot = useCallback(
    (
      docId: string,
      variantId: string,
      slotId: string,
      updater: (slot: ShikigamiSlotConfig) => ShikigamiSlotConfig,
    ) => setStore((prev) => updateSlotInStoredLibrary(prev, docId, variantId, slotId, updater)),
    [],
  );
  const updateActiveVariant = useCallback(
    (updater: (variant: LineupVariant) => LineupVariant) =>
      updateActiveDocument((doc) => mapActiveVariant(doc, updater)),
    [updateActiveDocument],
  );
  const updateSlot = useCallback(
    (slotId: string, updater: (slot: ShikigamiSlotConfig) => ShikigamiSlotConfig) =>
      updateActiveVariant((variant) => ({
        ...variant,
        slots: variant.slots.map((slot) => (slot.id === slotId ? updater(slot) : slot)),
      })),
    [updateActiveVariant],
  );
  const updateOnmyoji = useCallback(
    (updater: (onmyoji: OnmyojiSlotConfig) => OnmyojiSlotConfig) =>
      updateActiveVariant((variant) => ({ ...variant, onmyoji: updater(variant.onmyoji) })),
    [updateActiveVariant],
  );
  const moveSlot = useCallback(
    (index: number, delta: -1 | 1) =>
      updateActiveVariant((variant) => swapVariantSlots(variant, index, delta)),
    [updateActiveVariant],
  );

  const addVariant = useCallback(() => {
    updateActiveDocument(appendClonedVariant);
    showToast('已复制当前配置为新档位');
  }, [updateActiveDocument, showToast]);

  const createNewLineup = useCallback(() => {
    const id = `custom-${Date.now().toString(36)}`;
    const nextDoc = createEmptyLineupDocument(id, `新建自定义阵容 ${store.documents.length + 1}`);
    setStore((prev) => upsertLineupDocument(prev, nextDoc));
    setSelectedSlotId('slot-1');
    showToast('已新建空白阵容');
  }, [store.documents.length, showToast]);

  const duplicateActiveLineup = useCallback(() => {
    setStore((prev) => duplicateLineupDocument(prev, prev.activeDocId).store);
    showToast('已复制当前阵容');
  }, [showToast]);

  const removeLineup = useCallback(
    (docId: string) => {
      setStore((prev) => deleteLineupDocument(prev, docId));
      setSelectedSlotId('slot-1');
      showToast('已从本地阵容库删除');
    },
    [showToast],
  );

  const importDocument = useCallback(
    (doc: LineupDocument, notice?: string) => {
      setStore((prev) => upsertLineupDocument(prev, doc));
      setSelectedSlotId('slot-1');
      showToast(notice ?? `已导入阵容「${doc.title}」`);
    },
    [showToast],
  );

  const sendToSoulCalculator = useCallback(
    (singleSlotId?: string) => {
      const payload = buildSoulCalculatorHandoff(activeDoc, activeVariant.id, singleSlotId);
      if (payload.members.length === 0) {
        showToast('请先为至少一名式神配置图鉴角色与御魂要求');
        return;
      }
      saveSoulCalculatorHandoff(payload);
      showToast(
        singleSlotId
          ? `已将 ${payload.members[0].heroName} 发送至御魂计算器`
          : `已将整队 ${payload.members.length} 名式神发送至御魂计算器`,
      );
      onOpenSection?.('soul-calculator');
    },
    [activeDoc, activeVariant.id, onOpenSection, showToast],
  );

  return {
    store,
    activeDoc,
    activeVariant,
    selectedSlotId,
    setSelectedSlotId,
    viewMode,
    setViewMode,
    ruleReport,
    toast,
    showToast,
    selectDocument,
    updateActiveDocument,
    updateActiveVariant,
    updateSlot,
    updateDocumentSlot,
    updateOnmyoji,
    moveSlot,
    addVariant,
    createNewLineup,
    duplicateActiveLineup,
    removeLineup,
    importDocument,
    sendToSoulCalculator,
  };
}

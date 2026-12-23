/** @file 验证阵容本地存储 CRUD/JSON 导入导出、useLineupWorkbench 与 useLineupDialogs 全链路。 */
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBuiltinLineupDocuments } from '../../src/features/lineup-configurations/data/lineup-builtins';
import { useLineupDialogs } from '../../src/features/lineup-configurations/hooks/useLineupDialogs';
import { useLineupWorkbench } from '../../src/features/lineup-configurations/hooks/useLineupWorkbench';
import {
  clearSoulCalculatorHandoff,
  createDefaultLineupLibrary,
  deleteLineupDocument,
  duplicateLineupDocument,
  exportLineupLibraryJson,
  importLineupLibraryJson,
  LINEUP_LIBRARY_STORAGE_KEY,
  loadLineupLibrary,
  readSoulCalculatorHandoff,
} from '../../src/features/lineup-configurations/services/lineup-storage';

afterEach(() => {
  localStorage.clear();
  clearSoulCalculatorHandoff();
  vi.restoreAllMocks();
});

describe('lineup-storage 持久化与导入导出边界', () => {
  it('处理损坏 JSON、空列表回退、复制/删除兜底与单/多文档 JSON 导入异常', () => {
    localStorage.setItem(LINEUP_LIBRARY_STORAGE_KEY, '{broken');
    expect(loadLineupLibrary().documents.length).toBeGreaterThan(0);

    localStorage.setItem(LINEUP_LIBRARY_STORAGE_KEY, JSON.stringify({ documents: [] }));
    expect(loadLineupLibrary().documents.length).toBeGreaterThan(0);

    const store = createDefaultLineupLibrary();
    expect(duplicateLineupDocument(store, 'nonexistent').duplicated).toBeNull();
    const { store: dupStore, duplicated } = duplicateLineupDocument(store, store.activeDocId);
    expect(duplicated?.title).toContain('（副本）');

    /** 删光所有文档时自动恢复内置范例，不出现空库。 */
    let current = dupStore;
    for (const doc of [...current.documents]) {
      current = deleteLineupDocument(current, doc.id);
    }
    expect(current.documents.length).toBeGreaterThan(0);

    /** JSON 导出与三种格式导入（容器、数组、单文档）及非法载荷抛错。 */
    const exported = exportLineupLibraryJson(store.documents);
    expect(importLineupLibraryJson(exported).length).toBe(store.documents.length);
    expect(importLineupLibraryJson(JSON.stringify(store.documents[0]))).toHaveLength(1);
    expect(importLineupLibraryJson(JSON.stringify(store.documents)).length).toBe(
      store.documents.length,
    );
    expect(() => importLineupLibraryJson('[]')).toThrow('未找到合法');
    expect(() => importLineupLibraryJson(JSON.stringify({ documents: [{}] }))).toThrow(
      '不包含有效',
    );
    expect(() => importLineupLibraryJson('123')).toThrow('不符合');
  });
});

describe('useLineupWorkbench 与 useLineupDialogs Hook 状态流转', () => {
  it('useLineupWorkbench 覆盖新建/复制/删除/切换视图/调序/新增档位与计算器交接', () => {
    const onOpenSection = vi.fn();
    const { result } = renderHook(() => useLineupWorkbench({ snapshot: null, onOpenSection }));

    act(() => result.current.setViewMode('immersive'));
    expect(result.current.viewMode).toBe('immersive');

    const initialCount = result.current.store.documents.length;
    act(() => result.current.createNewLineup());
    expect(result.current.store.documents.length).toBe(initialCount + 1);

    /** 新建空白阵容未配式神时发送计算器给出提示而不跳转。 */
    act(() => result.current.sendToSoulCalculator());
    expect(onOpenSection).not.toHaveBeenCalled();

    /** 切回首个内置完整阵容，执行新增档位、槽位移动、复制、删除与整队交接。 */
    const builtinId = createBuiltinLineupDocuments()[0].id;
    act(() => result.current.selectDocument(builtinId));
    const prevVariants = result.current.activeDoc.variants.length;
    act(() => result.current.addVariant());
    expect(result.current.activeDoc.variants.length).toBe(prevVariants + 1);

    act(() => result.current.moveSlot(0, 1));
    act(() => result.current.sendToSoulCalculator());
    expect(onOpenSection).toHaveBeenCalledWith('soul-calculator');
    expect(readSoulCalculatorHandoff()?.members.length).toBeGreaterThan(0);

    act(() => result.current.duplicateActiveLineup());
    const dupId = result.current.activeDoc.id;
    act(() => result.current.removeLineup(dupId));
    expect(result.current.store.documents.some((d) => d.id === dupId)).toBe(false);
  });

  it('useLineupDialogs 覆盖五类资产回写（主式神/替补/三套御魂/契灵）、短码绑定与复制', () => {
    const builtin = createBuiltinLineupDocuments()[0];
    const variant = builtin.variants[0];
    const slotId = variant.slots[0].id;
    const updateSlot = vi.fn();
    const updateOnmyoji = vi.fn();
    const updateActiveVariant = vi.fn();
    const showToast = vi.fn();

    const { result } = renderHook(() =>
      useLineupDialogs({
        activeVariant: variant,
        updateSlot,
        updateOnmyoji,
        updateActiveVariant,
        showToast,
      }),
    );

    act(() => result.current.handleCopyText('|TA|ca2a4e7eef2000160591a6f556778122', '游戏文字码'));
    expect(showToast).toHaveBeenCalledWith('已复制游戏文字码');
    act(() => result.current.handleBindShortCode('|TA|123|'));
    expect(updateActiveVariant).toHaveBeenCalledTimes(1);
    act(() => result.current.handleBindShortCode(''));
    expect(showToast).toHaveBeenLastCalledWith('已清除官方短码绑定');

    /** 依次打开并回写主式神、替补、主套、副套、第三套和契灵。 */
    act(() => result.current.openHeroPicker(slotId, 'mainHero'));
    act(() => result.current.applyPickedAsset('330'));
    act(() => result.current.openHeroPicker(slotId, 'subHero'));
    act(() => result.current.applyPickedAsset('219'));
    act(() => result.current.openSoulPicker(slotId, 'mainSet'));
    act(() => result.current.applyPickedAsset('300002'));
    act(() => result.current.openSoulPicker(slotId, 'subSet'));
    act(() => result.current.applyPickedAsset('300050'));
    act(() => result.current.openSoulPicker(slotId, 'thirdSet'));
    act(() => result.current.applyPickedAsset('300004'));
    act(() => result.current.openHunlingPicker());
    act(() => result.current.applyPickedAsset('3'));

    expect(updateSlot).toHaveBeenCalledTimes(5);
    expect(updateOnmyoji).toHaveBeenCalledTimes(1);
  });
});

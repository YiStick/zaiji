/** @file 管理多套 v2 御魂规则方案的切换、编辑、增删、流派开关、恢复默认及双格式 JSON 导入导出。 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { cloneRulePreset, defaultRulePresetsStore } from '../model/rule-preset-builtins';
import {
  exportRulePresetJson,
  parseImportedRulePreset,
  type RulePresetImportPreview,
} from '../model/rule-preset-json';
import {
  deleteGroupFromStore,
  removePresetFromStore,
  renamePresetInStore,
  replacePresetInStore,
  resetBuiltinInStore,
  upsertGroupInStore,
} from '../model/rule-preset-store-ops';
import type {
  SoulRuleGroup,
  SoulRulePreset,
  SoulRulePresetsStore,
} from '../model/rule-preset-types';
import {
  loadSoulRulePresetsStore,
  saveSoulRulePresetsStore,
} from '../services/rule-presets-storage';

/** 统一管理御魂规则方案库状态与紧凑持久化，供「御魂规则」双视图编辑器与「+15 满级整理」共享。@returns 方案状态与操作集。 */
export function useSoulRulePresets() {
  const [initState] = useState<{ store: SoulRulePresetsStore; error: string }>(() => {
    try {
      return { store: loadSoulRulePresetsStore(), error: '' };
    } catch {
      return {
        store: defaultRulePresetsStore(),
        error: '已保存的御魂规则方案格式异常，已暂用默认方案；保存前请核对或导出备份。',
      };
    }
  });
  const [store, setStore] = useState<SoulRulePresetsStore>(initState.store);
  const storeRef = useRef(store);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(initState.error);

  const commit = useCallback(async (next: SoulRulePresetsStore | null): Promise<boolean> => {
    if (!next) return false;
    setSaving(true);
    setError('');
    try {
      await saveSoulRulePresetsStore(next);
      storeRef.current = next;
      setStore(next);
      return true;
    } catch (reason) {
      setError(`保存御魂规则方案失败：${String(reason)}`);
      return false;
    } finally {
      setSaving(false);
    }
  }, []);

  const activePreset = useMemo(
    () => store.presets.find((p) => p.id === store.activeId) ?? store.presets[0],
    [store],
  );

  const selectPreset = useCallback(
    (id: string) => {
      const cur = storeRef.current;
      return commit(cur.presets.some((p) => p.id === id) ? { ...cur, activeId: id } : null);
    },
    [commit],
  );

  const savePreset = useCallback(
    (next: SoulRulePreset) => commit(replacePresetInStore(storeRef.current, next)),
    [commit],
  );

  const createPreset = useCallback(
    async (name: string, baseId?: string): Promise<SoulRulePreset | null> => {
      const cur = storeRef.current;
      const base = cur.presets.find((p) => p.id === (baseId ?? cur.activeId)) ?? cur.presets[0];
      const created = cloneRulePreset(base, name.trim() || '自定义档位');
      const ok = await commit({
        ...cur,
        activeId: created.id,
        presets: [...cur.presets, created],
      });
      return ok ? created : null;
    },
    [commit],
  );

  const duplicatePreset = useCallback(
    (id: string, name?: string) => {
      const cur = storeRef.current;
      const target = cur.presets.find((p) => p.id === id) ?? cur.presets[0];
      return createPreset(name ?? `${target.name}（副本）`, target.id);
    },
    [createPreset],
  );

  const renamePreset = useCallback(
    (id: string, name: string) => commit(renamePresetInStore(storeRef.current, id, name)),
    [commit],
  );

  const deletePreset = useCallback(
    (id: string) => commit(removePresetFromStore(storeRef.current, id)),
    [commit],
  );

  const resetBuiltinPreset = useCallback(
    (id: string) => commit(resetBuiltinInStore(storeRef.current, id)),
    [commit],
  );

  const upsertGroup = useCallback(
    (presetId: string, group: SoulRuleGroup) =>
      commit(upsertGroupInStore(storeRef.current, presetId, group)),
    [commit],
  );

  const deleteGroup = useCallback(
    (presetId: string, groupId: string) =>
      commit(deleteGroupFromStore(storeRef.current, presetId, groupId)),
    [commit],
  );

  const exportPresetJson = useCallback((id?: string): string => {
    const cur = storeRef.current;
    return exportRulePresetJson(
      cur.presets.find((p) => p.id === (id ?? cur.activeId)) ?? cur.presets[0],
    );
  }, []);

  const previewImportJson = useCallback(
    (rawText: string): RulePresetImportPreview => parseImportedRulePreset(rawText),
    [],
  );

  const commitImportPreset = useCallback(
    async (
      preset: SoulRulePreset,
      activate = true,
      mergeMode: 'append' | 'replace' = 'append',
    ): Promise<SoulRulePreset | null> => {
      const cur = storeRef.current;
      if (mergeMode === 'replace') {
        const target = cur.presets.find((p) => p.id === cur.activeId) ?? cur.presets[0];
        const overwritten: SoulRulePreset = {
          ...preset,
          id: target.id,
          name: target.builtin ? target.name : preset.name || target.name,
          builtin: target.builtin,
          updatedAt: new Date().toISOString(),
        };
        const ok = await commit(replacePresetInStore(cur, overwritten));
        return ok ? overwritten : null;
      }
      const imported: SoulRulePreset = {
        ...preset,
        id: cur.presets.some((p) => p.id === preset.id) ? `${preset.id}-copy` : preset.id,
        builtin: false,
        updatedAt: new Date().toISOString(),
      };
      const ok = await commit({
        ...cur,
        activeId: activate ? imported.id : cur.activeId,
        presets: [...cur.presets, imported],
      });
      return ok ? imported : null;
    },
    [commit],
  );

  return {
    store,
    presets: store.presets,
    activePreset,
    activeId: store.activeId,
    saving,
    error,
    selectPreset,
    savePreset,
    createPreset,
    duplicatePreset,
    renamePreset,
    deletePreset,
    resetBuiltinPreset,
    upsertGroup,
    deleteGroup,
    exportPresetJson,
    previewImportJson,
    commitImportPreset,
    dismissError: () => setError(''),
  };
}

/** @file 管理多套 v2 御魂规则方案的切换、编辑、增删、流派开关、恢复默认及双格式 JSON 导入导出。 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { cloneRulePreset, defaultRulePresetsStore } from '../model/rule-preset-builtins';
import {
  exportRulePresetJson,
  parseImportedRulePreset,
  type RulePresetImportPreview,
} from '../model/rule-preset-json';
import {
  buildImportedPresetMutation,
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
  const confirmedStoreRef = useRef(initState.store);
  const pendingStoreRef = useRef(initState.store);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());
  const pendingCountRef = useRef(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(initState.error);

  const enqueueMutation = useCallback(
    async <T = undefined>(
      compute: (latest: SoulRulePresetsStore) => { next: SoulRulePresetsStore | null; value?: T },
    ): Promise<{ ok: boolean; value?: T }> => {
      const { next, value } = compute(pendingStoreRef.current);
      if (!next) return { ok: false };
      pendingStoreRef.current = next;
      setStore(next);
      setError('');
      pendingCountRef.current += 1;
      setSaving(true);
      const run = writeChainRef.current.then(async () => {
        await saveSoulRulePresetsStore(next);
        confirmedStoreRef.current = next;
      });
      writeChainRef.current = run.then(
        () => undefined,
        () => undefined,
      );
      try {
        await run;
        return { ok: true, value };
      } catch (reason) {
        if (pendingStoreRef.current === next) {
          pendingStoreRef.current = confirmedStoreRef.current;
          setStore(confirmedStoreRef.current);
        }
        setError(`保存御魂规则方案失败：${String(reason)}`);
        return { ok: false };
      } finally {
        pendingCountRef.current = Math.max(0, pendingCountRef.current - 1);
        if (pendingCountRef.current === 0) setSaving(false);
      }
    },
    [],
  );

  const commitUpdater = useCallback(
    async (updater: (cur: SoulRulePresetsStore) => SoulRulePresetsStore | null): Promise<boolean> =>
      (await enqueueMutation((cur) => ({ next: updater(cur) }))).ok,
    [enqueueMutation],
  );

  const activePreset = useMemo(
    () => store.presets.find((p) => p.id === store.activeId) ?? store.presets[0],
    [store],
  );

  const selectPreset = useCallback(
    (id: string) =>
      commitUpdater((cur) =>
        cur.presets.some((p) => p.id === id) ? { ...cur, activeId: id } : null,
      ),
    [commitUpdater],
  );
  const savePreset = useCallback(
    (next: SoulRulePreset) => commitUpdater((cur) => replacePresetInStore(cur, next)),
    [commitUpdater],
  );
  const createPreset = useCallback(
    async (name: string, baseId?: string): Promise<SoulRulePreset | null> => {
      const res = await enqueueMutation((cur) => {
        const base = cur.presets.find((p) => p.id === (baseId ?? cur.activeId)) ?? cur.presets[0];
        const created = cloneRulePreset(base, name.trim() || '自定义档位');
        return {
          next: { ...cur, activeId: created.id, presets: [...cur.presets, created] },
          value: created,
        };
      });
      return res.ok ? (res.value ?? null) : null;
    },
    [enqueueMutation],
  );
  const duplicatePreset = useCallback(
    (id: string, name?: string) => {
      const cur = pendingStoreRef.current;
      const target = cur.presets.find((p) => p.id === id) ?? cur.presets[0];
      return createPreset(name ?? `${target.name}（副本）`, target.id);
    },
    [createPreset],
  );
  const renamePreset = useCallback(
    (id: string, name: string) => commitUpdater((cur) => renamePresetInStore(cur, id, name)),
    [commitUpdater],
  );
  const deletePreset = useCallback(
    (id: string) => commitUpdater((cur) => removePresetFromStore(cur, id)),
    [commitUpdater],
  );
  const resetBuiltinPreset = useCallback(
    (id: string) => commitUpdater((cur) => resetBuiltinInStore(cur, id)),
    [commitUpdater],
  );
  const upsertGroup = useCallback(
    (presetId: string, group: SoulRuleGroup) =>
      commitUpdater((cur) => upsertGroupInStore(cur, presetId, group)),
    [commitUpdater],
  );
  const deleteGroup = useCallback(
    (presetId: string, groupId: string) =>
      commitUpdater((cur) => deleteGroupFromStore(cur, presetId, groupId)),
    [commitUpdater],
  );
  const exportPresetJson = useCallback((id?: string): string => {
    const cur = pendingStoreRef.current;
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
      const res = await enqueueMutation((cur) =>
        buildImportedPresetMutation(cur, preset, activate, mergeMode),
      );
      return res.ok ? (res.value ?? null) : null;
    },
    [enqueueMutation],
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

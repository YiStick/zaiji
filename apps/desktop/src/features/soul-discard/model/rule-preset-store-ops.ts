/** @file 提供御魂规则方案库的纯函数变更操作，供 Hook 与单元测试复用。 */
import { createBuiltinRulePresets } from './rule-preset-builtins';
import type { SoulRuleGroup, SoulRulePreset, SoulRulePresetsStore } from './rule-preset-types';

/** 替换方案库中指定方案并刷新时间戳。@param store 当前库。@param next 新方案。@returns 更新后的库。 */
export function replacePresetInStore(
  store: SoulRulePresetsStore,
  next: SoulRulePreset,
): SoulRulePresetsStore {
  const updated: SoulRulePreset = { ...next, updatedAt: new Date().toISOString() };
  return {
    ...store,
    presets: store.presets.map((p) => (p.id === updated.id ? updated : p)),
  };
}

/** 重命名指定方案，空名称返回 null。@param store 当前库。@param id 方案编号。@param name 新名称。@returns 新库或 null。 */
export function renamePresetInStore(
  store: SoulRulePresetsStore,
  id: string,
  name: string,
): SoulRulePresetsStore | null {
  const trimmed = name.trim();
  if (!trimmed || !store.presets.some((p) => p.id === id)) return null;
  return {
    ...store,
    presets: store.presets.map((p) =>
      p.id === id ? { ...p, name: trimmed.slice(0, 80), updatedAt: new Date().toISOString() } : p,
    ),
  };
}

/** 删除自定义方案（内置方案不可删）。@param store 当前库。@param id 方案编号。@returns 新库或 null。 */
export function removePresetFromStore(
  store: SoulRulePresetsStore,
  id: string,
): SoulRulePresetsStore | null {
  const target = store.presets.find((p) => p.id === id);
  if (!target || target.builtin) return null;
  const presets = store.presets.filter((p) => p.id !== id);
  return {
    ...store,
    activeId: store.activeId === id ? presets[0].id : store.activeId,
    presets,
  };
}

/** 恢复指定内置方案为出厂默认配置。@param store 当前库。@param id 内置方案编号。@returns 新库或 null。 */
export function resetBuiltinInStore(
  store: SoulRulePresetsStore,
  id: string,
): SoulRulePresetsStore | null {
  const fresh = createBuiltinRulePresets().find((p) => p.id === id);
  if (!fresh) return null;
  return {
    ...store,
    presets: store.presets.map((p) => (p.id === id ? fresh : p)),
  };
}

/** 在指定方案中新增或更新一条规则组。@param store 当前库。@param presetId 方案编号。@param group 规则组。@returns 新库或 null。 */
export function upsertGroupInStore(
  store: SoulRulePresetsStore,
  presetId: string,
  group: SoulRuleGroup,
): SoulRulePresetsStore | null {
  const target = store.presets.find((p) => p.id === presetId);
  if (!target) return null;
  const exists = target.groups.some((g) => g.id === group.id);
  const groups = exists
    ? target.groups.map((g) => (g.id === group.id ? group : g))
    : [...target.groups, group];
  return replacePresetInStore(store, { ...target, groups });
}

/** 从指定方案删除一条规则组。@param store 当前库。@param presetId 方案编号。@param groupId 规则组编号。@returns 新库或 null。 */
export function deleteGroupFromStore(
  store: SoulRulePresetsStore,
  presetId: string,
  groupId: string,
): SoulRulePresetsStore | null {
  const target = store.presets.find((p) => p.id === presetId);
  if (!target) return null;
  return replacePresetInStore(store, {
    ...target,
    groups: target.groups.filter((g) => g.id !== groupId),
  });
}

/** 计算外部导入方案在追加或覆盖模式下的目标方案库与实际落盘方案对象。 */
export function buildImportedPresetMutation(
  cur: SoulRulePresetsStore,
  preset: SoulRulePreset,
  activate: boolean,
  mergeMode: 'append' | 'replace',
): { next: SoulRulePresetsStore; value: SoulRulePreset } {
  if (mergeMode === 'replace') {
    const target = cur.presets.find((p) => p.id === cur.activeId) ?? cur.presets[0];
    const overwritten: SoulRulePreset = {
      ...preset,
      id: target.id,
      name: target.builtin ? target.name : preset.name || target.name,
      builtin: target.builtin,
      updatedAt: new Date().toISOString(),
    };
    return { next: replacePresetInStore(cur, overwritten), value: overwritten };
  }
  const imported: SoulRulePreset = {
    ...preset,
    id: cur.presets.some((p) => p.id === preset.id) ? `${preset.id}-copy` : preset.id,
    builtin: false,
    updatedAt: new Date().toISOString(),
  };
  return {
    next: {
      ...cur,
      activeId: activate ? imported.id : cur.activeId,
      presets: [...cur.presets, imported],
    },
    value: imported,
  };
}

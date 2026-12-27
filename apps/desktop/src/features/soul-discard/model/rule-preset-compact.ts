/** @file 实现 v2 规则方案的紧凑增量序列化与 78 套静态底座还原，避免单键超出 256KB 限制。 */
import { normalizeSoulRuleGroup } from '../../../shared/preferences/soul-rule-group-normalizer';
import { isBuiltinPresetId } from './rule-preset-builtins';
import type {
  CompactSoulRulePreset,
  SoulRuleGroup,
  SoulRulePreset,
  SoulRulePresetsStore,
} from './rule-preset-types';
import { CATALOG_GROUP_BY_ID, createCatalogRuleGroups } from './soul-set-catalog-rules';

/** 将单套内存方案压缩为紧凑落盘格式：基于 78 套底座仅记录启停、删除与被改动/新增的规则组。@param preset 内存方案。@returns 紧凑落盘对象。 */
export function compactPresetForStorage(preset: SoulRulePreset): CompactSoulRulePreset {
  const normalizedGroups = preset.groups.map((group) => normalizeSoulRuleGroup(group));
  const baseBuiltinId =
    preset.baseBuiltinId ?? (isBuiltinPresetId(preset.id) ? preset.id : undefined);
  if (!baseBuiltinId) {
    return {
      id: preset.id,
      name: preset.name,
      description: preset.description,
      builtin: preset.builtin,
      updatedAt: preset.updatedAt,
      upgradePolicy: preset.upgradePolicy,
      extremeProtection: preset.extremeProtection,
      groups: normalizedGroups,
    };
  }
  const presentIds = new Set<string>();
  const disabledGroupIds: string[] = [];
  const overrideGroups: SoulRuleGroup[] = [];
  for (const group of normalizedGroups) {
    presentIds.add(group.id);
    const base = CATALOG_GROUP_BY_ID.get(group.id);
    if (!base) {
      overrideGroups.push(group);
      continue;
    }
    if (JSON.stringify(group) === JSON.stringify(base)) continue;
    if (!group.enabled && JSON.stringify({ ...group, enabled: true }) === JSON.stringify(base)) {
      disabledGroupIds.push(group.id);
    } else {
      overrideGroups.push(group);
    }
  }
  const deletedGroupIds = [...CATALOG_GROUP_BY_ID.keys()].filter((id) => !presentIds.has(id));
  return {
    id: preset.id,
    name: preset.name,
    description: preset.description,
    builtin: preset.builtin,
    baseBuiltinId,
    updatedAt: preset.updatedAt,
    upgradePolicy: preset.upgradePolicy,
    extremeProtection: preset.extremeProtection,
    ...(disabledGroupIds.length ? { disabledGroupIds } : {}),
    ...(deletedGroupIds.length ? { deletedGroupIds } : {}),
    ...(overrideGroups.length ? { overrideGroups } : {}),
  };
}

/** 将磁盘紧凑方案还原为包含全量 78 套规则组的内存运行方案。@param compact 磁盘对象。@returns 内存方案。 */
export function hydrateCompactPreset(compact: CompactSoulRulePreset): SoulRulePreset {
  const baseFields = {
    id: compact.id,
    name: compact.name,
    description: compact.description,
    builtin: compact.builtin,
    ...(compact.baseBuiltinId ? { baseBuiltinId: compact.baseBuiltinId } : {}),
    updatedAt: compact.updatedAt,
    upgradePolicy: compact.upgradePolicy,
    extremeProtection: compact.extremeProtection,
  };
  if (compact.groups) {
    return { ...baseFields, groups: compact.groups.map((group) => normalizeSoulRuleGroup(group)) };
  }
  const deleted = new Set(compact.deletedGroupIds ?? []);
  const disabled = new Set(compact.disabledGroupIds ?? []);
  const overrides = new Map(
    (compact.overrideGroups ?? []).map((g) => {
      const normalized = normalizeSoulRuleGroup(g);
      return [normalized.id, normalized];
    }),
  );
  const groups: SoulRuleGroup[] = [];
  for (const base of createCatalogRuleGroups()) {
    if (deleted.has(base.id)) continue;
    const over = overrides.get(base.id);
    if (over) {
      groups.push(over);
      overrides.delete(base.id);
    } else {
      groups.push(disabled.has(base.id) ? { ...base, enabled: false } : base);
    }
  }
  for (const extra of overrides.values()) groups.push(extra);
  return { ...baseFields, groups };
}

/** 将内存方案库序列化为紧凑落盘载荷（单键体积极小，远低于 256KB 上限）。@param store 内存方案库。@returns 紧凑载荷。 */
export function serializeRulePresetsStore(store: SoulRulePresetsStore): {
  version: 2;
  activeId: string;
  presets: CompactSoulRulePreset[];
} {
  return {
    version: 2,
    activeId: store.activeId,
    presets: store.presets.map(compactPresetForStorage),
  };
}

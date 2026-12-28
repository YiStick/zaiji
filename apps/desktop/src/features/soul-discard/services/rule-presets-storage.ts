/** @file 负责 v2 御魂规则方案库的读取、紧凑增量写盘及旧版 v1/scoring 平滑迁移。 */
import {
  persistClientSetting,
  readClientSetting,
} from '../../../shared/preferences/client-settings';
import { normalizeSoulRuleGroup } from '../../../shared/preferences/soul-rule-group-normalizer';
import { validateSoulRulePresetsPayload } from '../../../shared/preferences/soul-rule-presets-schema';
import { createBuiltinRulePresets, defaultRulePresetsStore } from '../model/rule-preset-builtins';
import {
  compactPresetForStorage,
  hydrateCompactPreset,
  serializeRulePresetsStore,
} from '../model/rule-preset-compact';
import { migrateLegacyPresetPolicy } from '../model/rule-preset-json';
import {
  DEFAULT_RULE_PRESET_ID,
  SOUL_RULE_PRESETS_KEY,
  type CompactSoulRulePreset,
  type SoulRuleGroup,
  type SoulRulePreset,
  type SoulRulePresetsStore,
} from '../model/rule-preset-types';
import { defaultSoulScoringConfig, parseSoulScoringConfig } from '../model/scoring-config';

export { compactPresetForStorage, hydrateCompactPreset, serializeRulePresetsStore };

const legacyScoringKey = 'zaiji-soul-scoring-v1';

/** 迁移旧版 `zaiji-soul-scoring-v1` 自定义配置为一条基于 78 套底座的自定义方案。@param rawLegacy 旧 JSON。@returns 方案或 null。 */
function migrateLegacyScoring(rawLegacy: string | null): SoulRulePreset | null {
  if (!rawLegacy) return null;
  try {
    const legacy = parseSoulScoringConfig(JSON.parse(rawLegacy) as unknown);
    const baseDefault = defaultSoulScoringConfig();
    const customized =
      legacy.singleKeep !== baseDefault.singleKeep ||
      legacy.pairKeep !== baseDefault.pairKeep ||
      legacy.multiKeep !== baseDefault.multiKeep ||
      Object.keys(legacy.overrides).length > 0;
    if (!customized) return null;
    const mid = createBuiltinRulePresets().find((p) => p.id === DEFAULT_RULE_PRESET_ID)!;
    return {
      ...mid,
      id: 'migrated-legacy-v1',
      name: `${legacy.name}（旧版迁移）`.slice(0, 80),
      description: `已自动从旧版评分配置迁移至 v2（原单/双/多属性线：${legacy.singleKeep}/${legacy.pairKeep}/${legacy.multiKeep}）。`,
      builtin: false,
      baseBuiltinId: DEFAULT_RULE_PRESET_ID,
      updatedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

/** 将旧版 v1 方案库平滑迁移至 v2（映射 novice-relaxed→low-novice、shu-70-baseline→medium-balanced，保留自定义方案）。 */
function migrateV1Store(parsed: Record<string, unknown>): SoulRulePresetsStore {
  const builtins = createBuiltinRulePresets();
  const customs: SoulRulePreset[] = [];
  for (const item of parsed.presets as Record<string, unknown>[]) {
    if (item.builtin === true) continue;
    customs.push({
      id: String(item.id),
      name: String(item.name),
      description: String(item.description ?? ''),
      builtin: false,
      updatedAt: String(item.updatedAt ?? new Date().toISOString()),
      upgradePolicy: migrateLegacyPresetPolicy(item),
      extremeProtection: item.extremeProtection as SoulRulePreset['extremeProtection'],
      groups: ((item.groups as SoulRuleGroup[]) ?? []).map((group) =>
        normalizeSoulRuleGroup(group),
      ),
    });
  }
  const all = [...builtins, ...customs];
  const rawActive = String(parsed.activeId ?? DEFAULT_RULE_PRESET_ID);
  const mappedActive =
    rawActive === 'novice-relaxed'
      ? 'low-novice'
      : rawActive === 'shu-70-baseline'
        ? DEFAULT_RULE_PRESET_ID
        : rawActive;
  return {
    version: 2,
    activeId: all.some((p) => p.id === mappedActive) ? mappedActive : DEFAULT_RULE_PRESET_ID,
    presets: all,
  };
}

/** 确保 3 套内置档位完整存在且顺序固定（高/中/低 + 自定义）。 */
function ensureBuiltins(store: SoulRulePresetsStore): SoulRulePresetsStore {
  const defaults = createBuiltinRulePresets();
  const byId = new Map(store.presets.map((p) => [p.id, p]));
  const orderedBuiltins = defaults.map((def) => {
    const saved = byId.get(def.id);
    return saved && saved.builtin ? saved : def;
  });
  const presets = [...orderedBuiltins, ...store.presets.filter((p) => !p.builtin)];
  return {
    version: 2,
    activeId: presets.some((p) => p.id === store.activeId)
      ? store.activeId
      : DEFAULT_RULE_PRESET_ID,
    presets,
  };
}

/** 读取并校验规则方案库；自动还原 78 套底座与平滑迁移旧版配置。@returns 内存方案库。 */
export function loadSoulRulePresetsStore(): SoulRulePresetsStore {
  const raw = readClientSetting(SOUL_RULE_PRESETS_KEY);
  if (raw === null) {
    const initial = defaultRulePresetsStore();
    const migrated = migrateLegacyScoring(readClientSetting(legacyScoringKey));
    return migrated ? { ...initial, presets: [...initial.presets, migrated] } : initial;
  }
  const parsed: unknown = JSON.parse(raw);
  validateSoulRulePresetsPayload(parsed);
  const record = parsed as Record<string, unknown>;
  if (record.version === 1) return migrateV1Store(record);
  return ensureBuiltins({
    version: 2,
    activeId: String(record.activeId),
    presets: (record.presets as CompactSoulRulePreset[]).map(hydrateCompactPreset),
  });
}

/** 压缩、校验并持久化规则方案库至独立设置文件。@param store 待保存内存方案库。@returns 完成任务。 */
export async function saveSoulRulePresetsStore(store: SoulRulePresetsStore): Promise<void> {
  const compact = serializeRulePresetsStore(store);
  validateSoulRulePresetsPayload(compact);
  await persistClientSetting(SOUL_RULE_PRESETS_KEY, JSON.stringify(compact));
}

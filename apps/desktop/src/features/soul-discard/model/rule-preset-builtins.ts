/** @file 提供 3 套默认练度御魂整理方案（高/中/低练度，默认启用中练度）及新建/克隆工具。 */
import { createCatalogRuleGroups } from './soul-set-catalog-rules';
import {
  DEFAULT_RULE_PRESET_ID,
  type BuiltinRulePresetId,
  type SoulRuleGroup,
  type SoulRulePreset,
  type SoulRulePresetsStore,
  type SoulUpgradePolicy,
} from './rule-preset-types';

/** 当前出厂内置方案版本号时间戳。 */
export const BUILTIN_PRESET_STAMP = '2026-11-29T03:00:00.000Z';

/** 中练度默认核心判定参数，也供迁移旧配置与导入方案兜底使用。 */
export const DEFAULT_UPGRADE_POLICY: SoulUpgradePolicy = {
  allow2Legs: 'never',
  allow3Legs: 'full-only',
  minKeepUpgrades: 3,
  excellentUpgrades: 4,
  redundancyCount: 3,
  includeAssist: false,
};

/** 生成 3 套默认练度内置方案（高/中/低练度，默认启用 `medium-balanced`）。@returns 3 套内置方案。 */
export function createBuiltinRulePresets(): SoulRulePreset[] {
  const stamp = BUILTIN_PRESET_STAMP;
  return [
    {
      id: 'high-strict',
      name: '高练度 · 仅满4腿',
      description:
        '毕业与清仓推荐：仅保留满 4 腿（2/3 腿直接强弃，极速与单属性 4 提升豁免）；同款已有 ≥3 个命中 ≥4 次时，命中 3 次降为建议弃置。',
      builtin: true,
      baseBuiltinId: 'high-strict',
      updatedAt: stamp,
      upgradePolicy: {
        allow2Legs: 'never',
        allow3Legs: 'never',
        minKeepUpgrades: 3,
        excellentUpgrades: 4,
        redundancyCount: 3,
        includeAssist: false,
      },
      extremeProtection: {
        minSpeed: 16.0,
        true17Speed: true,
        protectHeadTail: true,
        minSingleAttrUpgrades: 4,
      },
      groups: createCatalogRuleGroups(),
    },
    {
      id: DEFAULT_RULE_PRESET_ID,
      name: '中练度 · 均衡推荐',
      description:
        '默认推荐：满 4 腿为主，3 腿仅留 4/4 全中极品，2 腿直接强弃；同款已有 ≥3 个命中 ≥4 次时，命中 3 次降为建议弃置；副速 ≥15.5 独立保护。',
      builtin: true,
      baseBuiltinId: 'medium-balanced',
      updatedAt: stamp,
      upgradePolicy: { ...DEFAULT_UPGRADE_POLICY },
      extremeProtection: {
        minSpeed: 15.5,
        true17Speed: true,
        protectHeadTail: true,
        minSingleAttrUpgrades: 4,
      },
      groups: createCatalogRuleGroups(),
    },
    {
      id: 'low-novice',
      name: '低练度 · 兼顾3腿',
      description:
        '新手与发育期推荐：2 腿 3/3 全中可留，3 腿正常参与 3~4 次评估；同款优秀件阈值放宽至 ≥5 个；副速 ≥14.0 独立保护。',
      builtin: true,
      baseBuiltinId: 'low-novice',
      updatedAt: stamp,
      upgradePolicy: {
        allow2Legs: 'full-only',
        allow3Legs: 'normal',
        minKeepUpgrades: 3,
        excellentUpgrades: 4,
        redundancyCount: 5,
        includeAssist: false,
      },
      extremeProtection: {
        minSpeed: 14.0,
        true17Speed: true,
        protectHeadTail: true,
        minSingleAttrUpgrades: 4,
      },
      groups: createCatalogRuleGroups(),
    },
  ];
}

/** 创建默认方案库快照，默认选中 `medium-balanced`。@returns 初始方案库。 */
export function defaultRulePresetsStore(): SoulRulePresetsStore {
  return {
    version: 2,
    activeId: DEFAULT_RULE_PRESET_ID,
    presets: createBuiltinRulePresets(),
  };
}

/** 递增序号，避免同一毫秒内连续新建或复制产生重复编号。 */
let presetIdSequence = 1;

/** 创建一条空白规则组，供用户在编辑器中针对指定套装或跨套新增自定义流派。@param id 可选编号。@param setNames 可选默认套装。@returns 新建规则组。 */
export function createEmptyRuleGroup(
  id = `group-${Date.now()}-${presetIdSequence++}`,
  setNames: readonly string[] = [],
): SoulRuleGroup {
  return {
    id,
    name: '自定义流派',
    enabled: true,
    description: '',
    setNames: [...setNames],
    slotMainPairs: [],
    innateStats: [],
    coreSubstats: ['critRateAdditionVal', 'critPowerAdditionVal'],
    generalSubstats: ['attackAdditionRate', 'speedAdditionVal'],
    requiredAllSubstats: [],
    forbiddenSubstats: [],
    minEffectiveScore: 6,
    minEffectiveUpgrades: 3,
    extremeSingleAttr: false,
    archetype: 'A1',
    heroes: [],
    ruleTier: 'L2',
  };
}

/** 校验某个编号是否为内置 3 档之一。@param id 候选编号。@returns 是否为内置档位编号。 */
export function isBuiltinPresetId(id: string | undefined): id is BuiltinRulePresetId {
  return id === 'high-strict' || id === 'medium-balanced' || id === 'low-novice';
}

/** 深拷贝一套方案作为新的自定义方案（保留 baseBuiltinId 以支持紧凑增量落盘）。@param source 来源方案。@param nextName 新名称。@param nextId 可选新编号。@returns 自定义方案副本。 */
export function cloneRulePreset(
  source: SoulRulePreset,
  nextName: string,
  nextId = `custom-${Date.now()}-${presetIdSequence++}`,
): SoulRulePreset {
  const baseBuiltinId =
    source.baseBuiltinId ?? (isBuiltinPresetId(source.id) ? source.id : undefined);
  return {
    ...structuredClone(source),
    id: nextId,
    name: nextName.trim() || `${source.name} 副本`,
    builtin: false,
    ...(baseBuiltinId ? { baseBuiltinId } : {}),
    updatedAt: new Date().toISOString(),
  };
}

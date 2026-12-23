/** @file 定义御魂整理 v2 规则方案类型、三档练度策略与持久化键常量，并转发 78 套目录选项。 */
export {
  ALL_SOUL_SET_NAMES,
  BOSS_SOUL_SET_NAMES,
  SOUL_ALL_SET_GROUPS,
  SOUL_ATTR_LABELS,
  SOUL_EFFECTIVE_ATTR_OPTIONS,
  SOUL_EFFECTIVE_ATTR_SET,
  SOUL_INNATE_STAT_OPTIONS,
  SOUL_SLOT_MAIN_OPTIONS,
  type SoulAttrOption,
  type SoulSetOption,
} from './soul-set-options';

/** 持久化至本机独立设置的规则方案白名单键名。 */
export const SOUL_RULE_PRESETS_KEY = 'zaiji-soul-rule-presets-v1';

/** 默认启用的内置规则方案编号（中练度 · 均衡推荐）。 */
export const DEFAULT_RULE_PRESET_ID = 'medium-balanced';

/** 三套内置练度档位唯一标识。 */
export type BuiltinRulePresetId = 'high-strict' | 'medium-balanced' | 'low-novice';

/** 14 大式神有效属性流派代码（A1–A14）。 */
export type SoulArchetypeCode =
  | 'A1'
  | 'A2'
  | 'A3'
  | 'A4'
  | 'A5'
  | 'A6'
  | 'A7'
  | 'A8'
  | 'A9'
  | 'A10'
  | 'A11'
  | 'A12'
  | 'A13'
  | 'A14';

/** 规则专属层级（L1 套装核心 > L2 兼容/两件套 > L3 同主属性兜底）。 */
export type SoulRuleTier = 'L1' | 'L2' | 'L3';

/** 瘸腿（2腿/3腿）保留策略：never 不留 / full-only 仅全中有效留 / normal 正常按强化命中次数评估。 */
export type LegRetentionMode = 'never' | 'full-only' | 'normal';

/** 三档弃置建议分级：强烈建议弃置 / 一般建议弃置 / 轻度建议弃置（同款冗余）。 */
export type DiscardSeverity = 'strong' | 'moderate' | 'redundancy';

/** 号位与主属性的配对条件。 */
export interface SlotMainPair {
  slot: number;
  main: string;
}

/** v2 核心强化命中次数、初始腿数与同款冗余降级策略。 */
export interface SoulUpgradePolicy {
  allow2Legs: LegRetentionMode;
  allow3Legs: LegRetentionMode;
  minKeepUpgrades: number;
  excellentUpgrades: number;
  redundancyCount: number;
  includeAssist: boolean;
}

/** 独立极速与单属性极限强化保护条件（P1，优先豁免于瘸腿与同款冗余淘汰）。 */
export interface SoulExtremeProtection {
  minSpeed: number;
  true17Speed: boolean;
  protectHeadTail: boolean;
  minSingleAttrUpgrades: number;
}

/** 单条可视化御魂规则组，覆盖套装、号位主属性、首领固有属性、式神流派与有效副属性。 */
export interface SoulRuleGroup {
  id: string;
  name: string;
  enabled: boolean;
  description: string;
  setNames: string[];
  slotMainPairs: SlotMainPair[];
  innateStats: string[];
  coreSubstats: string[];
  generalSubstats: string[];
  requiredAllSubstats: string[];
  forbiddenSubstats: string[];
  minEffectiveScore: number;
  minEffectiveUpgrades: number;
  extremeSingleAttr: boolean;
  archetype?: SoulArchetypeCode;
  heroes?: string[];
  ruleTier?: SoulRuleTier;
}

/** 完整的一套御魂整理规则方案（内存运行态恒为全量展开规则组）。 */
export interface SoulRulePreset {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  baseBuiltinId?: BuiltinRulePresetId;
  updatedAt: string;
  upgradePolicy: SoulUpgradePolicy;
  extremeProtection: SoulExtremeProtection;
  groups: SoulRuleGroup[];
}

/** 紧凑落盘格式：基于 78 套静态底座仅保存改动的启停、删除与覆写规则组。 */
export interface CompactSoulRulePreset {
  id: string;
  name: string;
  description: string;
  builtin: boolean;
  baseBuiltinId?: BuiltinRulePresetId;
  updatedAt: string;
  upgradePolicy: SoulUpgradePolicy;
  extremeProtection: SoulExtremeProtection;
  disabledGroupIds?: string[];
  deletedGroupIds?: string[];
  overrideGroups?: SoulRuleGroup[];
  groups?: SoulRuleGroup[];
}

/** 内存中的御魂规则方案库快照。 */
export interface SoulRulePresetsStore {
  version: 2;
  activeId: string;
  presets: SoulRulePreset[];
}

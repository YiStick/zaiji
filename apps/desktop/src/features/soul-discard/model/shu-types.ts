/** @file 定义姝酱满级用途、评分配置及逐用途判定证据，不包含游戏写入动作。 */

/** 作者规则中的实际属性名称与本工具原始字段映射。 */
export const shuAttributeKeys: Readonly<Record<string, string>> = {
  attack_flat: 'attackAdditionVal',
  attack_rate: 'attackAdditionRate',
  hp_flat: 'maxHpAdditionVal',
  hp_rate: 'maxHpAdditionRate',
  defense_flat: 'defenseAdditionVal',
  defense_rate: 'defenseAdditionRate',
  speed: 'speedAdditionVal',
  crit_rate: 'critRateAdditionVal',
  crit_damage: 'critPowerAdditionVal',
  effect_hit: 'debuffEnhance',
  effect_resist: 'debuffResist',
};

/** 套装与号位、主属性严格配对的有效用途；不沿用胚子腿数、等级或预览权重。 */
export interface ShuUseRule {
  /** id 用于配置覆盖；name 与 setName 仅为规则说明。 */
  id: string;
  name: string;
  setName: string;
  /** 同一规则中的号位与主属性必须成对匹配。 */
  pairs: readonly { slot: number; main: string }[];
  /** 有效属性及组合要求；all 为加号组合，any 为并列可考虑方向。 */
  keys: readonly string[];
  all: readonly string[];
  any: readonly string[];
  /** 单属性极限用途与普通组合分开保留。 */
  extreme: boolean;
}

/** 用户对某一用途的修改，未修改时使用已核对的作者条件。 */
export interface ShuRuleOverride {
  /** enabled、keys、requireAll 决定这条用途是否启用以及有效属性组合。 */
  enabled: boolean;
  keys: string[];
  requireAll: boolean;
  /** 达到该次数优先保留；null 使用配置中的按用途默认线。 */
  keepFrom: number | null;
}

/** 满级整理独立配置；保留线是崽记的保守策略，不称为博主原始数值。 */
export interface SoulScoringConfig {
  /** 固定结构版本，只用于 +15 六星御魂。 */
  version: 1;
  name: string;
  /** 单、双、多属性分别保留，不把单项六分套进多属性九分榜。 */
  singleKeep: number;
  pairKeep: number;
  multiKeep: number;
  /** 旧版配置兼容字段，仅供历史回归；正式高分保留不读取这两个开关。 */
  suggestWasted: boolean;
  suggestReplaced: boolean;
  /** 只保存实际修改，避免重复存储整份作者资料。 */
  overrides: Record<string, ShuRuleOverride>;
}

/** 一件御魂在某条适用规则中的评分和保留证据。 */
export interface ShuUseScore {
  /** 是否满足用途组合且已启用；未满足项只用于解释，不能触发高分保留。 */
  qualifies?: boolean;
  qualification?: string;
  /** 关联作者条件、真实有效次数、五次强化中的命中次数。 */
  id: string;
  name: string;
  keys: readonly string[];
  score: number;
  max: number;
  upgrades: number | null;
  keepFrom: number;
}

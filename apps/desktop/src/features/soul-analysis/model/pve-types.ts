/** @file 定义「御魂分析」板块二（PVE 输出矩阵与常规辅助式神）的核心输入与配置类型。 */
import type { PanelStats } from '../../soul-calculator/hero-panels';

export type {
  PveAssistCardResult,
  PveAssistPlanResult,
  PveBatchProgress,
  PveBatchResult,
  PveLoadoutResult,
  PveMatrixCellResult,
  PveMatrixResult,
  PveMatrixRowResult,
} from './pve-result-types';

/** PVE 求解支持的目标指标；百分比属性（暴击/暴伤/命中/抵抗）均使用原始小数（1 表示 100%）。 */
export type PveMetric =
  | 'attackCritDamage'
  | 'defenseCritDamage'
  | 'hpCritDamage'
  | 'attack'
  | 'defense'
  | 'hp'
  | 'critDamage'
  | 'speed'
  | 'effectHit'
  | 'effectResist';

/** 指标统计口径：total 表示含式神基础面板的最终总面板，bonus 表示纯御魂与套装提供的增量加成。 */
export type PvePanelMode = 'total' | 'bonus';

/** 单格或单方案的达标判档：毕业、达标、未达标、无可行解。 */
export type PveTier = 'graduated' | 'qualified' | 'below' | 'empty';

/** 输出四件套在当前 PVE 生态中的常用梯队分类。 */
export type PveSuitTier = 'T0' | 'T1' | 'T2';

/** 游戏快照中主属性的原始字段名。 */
export type PveMainAttrKey =
  | 'attackAdditionVal'
  | 'attackAdditionRate'
  | 'defenseAdditionVal'
  | 'defenseAdditionRate'
  | 'maxHpAdditionVal'
  | 'maxHpAdditionRate'
  | 'speedAdditionVal'
  | 'critRateAdditionVal'
  | 'critPowerAdditionVal'
  | 'debuffEnhance'
  | 'debuffResist';

/** 输出矩阵两件套列类型：首领两件套或任意散件两件套。 */
export type PveTwoPieceKind = 'boss' | 'scatter';

/** 主流 PVE 输出四件套行预设。 */
export interface PveOutputSuitPreset {
  /** 官方御魂套装编号、标准名称与界面紧凑短名。 */
  suitId: string;
  name: string;
  shortName: string;
  /** 实战推荐梯队与适用场景简述。 */
  tier: PveSuitTier;
  note: string;
}

/** 输出矩阵横向两件套列定义。 */
export interface PveTwoPieceColumn {
  /** 列唯一标识与套装编号（纯散件列为空）。 */
  id: string;
  suitId: string | null;
  /** 列展示名称、表头简称、性质与默认展示标记。 */
  name: string;
  shortName: string;
  kind: PveTwoPieceKind;
  isDefault: boolean;
  /** 列说明与适用边界。 */
  note: string;
}

/** 可切换的标杆输出式神模板。 */
export interface PveBenchmarkHero {
  /** 官网式神编号、官方标准名与稀有度。 */
  id: string;
  name: string;
  rarity: string;
  /** 默认求解指标与判档口径。 */
  metric: PveMetric;
  panelMode: PvePanelMode;
  /** 默认是否开启满暴要求，以及该式神机制上是否允许暴击（季为 false）。 */
  defaultFullCrit: boolean;
  canCrit: boolean;
  /** 默认最低最终速度与快捷配速档位。 */
  defaultMinSpeed: number | null;
  speedPresets: readonly number[];
  /** 产品默认达标与毕业参考线。 */
  qualifiedLine: number;
  graduatedLine: number;
  /** 模板短标签与口径特例说明。 */
  label: string;
  note: string;
}

/** 辅助式神单方案的套装搭配约束。 */
export type PveSetRecipe =
  | {
      /** 固定四件套搭配指定两件套或任意两件散件。 */
      kind: 'fourPlusTwo';
      fourSuitId: string;
      twoSuitId: string | null;
    }
  | {
      /** 六件纯散件最大化（自动计入自然凑成的两件套/六件套属性）。 */
      kind: 'scatter';
    }
  | {
      /** 防御加成最大化（精确覆盖不同防御套 2+2+2、同套 6 件与散件混搭）。 */
      kind: 'defenseTripleTwo';
    };

/** 常规 PVE 辅助式神的单个配装方案预设。 */
export interface PveAssistPlan {
  /** 方案唯一标识与展示标签。 */
  planId: string;
  label: string;
  /** 套装搭配方式、求解指标与口径。 */
  recipe: PveSetRecipe;
  metric: PveMetric;
  panelMode: PvePanelMode;
  /** 是否硬性要求满暴，及可选主属性与最低速度约束。 */
  requireFullCrit: boolean;
  mainAttrs?: Readonly<Partial<Record<number, readonly PveMainAttrKey[]>>>;
  minSpeed?: number | null;
  /** 产品参考达标线、毕业线与说明。 */
  qualifiedLine: number;
  graduatedLine: number;
  note: string;
}

/** 常规 PVE 辅助式神卡片预设（支持单式神多套方案）。 */
export interface PveAssistPreset {
  /** 卡片预设标识、式神信息、所属分组与定位短标签。 */
  id: string;
  heroId: string;
  heroName: string;
  rarity: string;
  group: 'core' | 'extended';
  roleTag: string;
  /** 该式神包含的一个或多个配装方案。 */
  plans: readonly PveAssistPlan[];
}

/** PVE 输出矩阵求解参数。 */
export interface PveMatrixOptions {
  /** 标杆式神编号、可选自定义裸面板与指标覆盖。 */
  heroId: string;
  customBasePanel?: PanelStats | null;
  metricOverride?: PveMetric | null;
  /** 满暴、超星、自定义最低速度、有效固有首领与扩展列开关。 */
  fullCritOnly: boolean;
  superStar: boolean;
  minSpeed: number | null;
  validInnateOnly: boolean;
  includeExtendedColumns: boolean;
  /** +15 与六星范围开关。 */
  maxLevelOnly: boolean;
  sixStarOnly: boolean;
  /** 自定义达标线、毕业线、额外四件套与单格分支预算上限。 */
  qualifiedLine?: number | null;
  graduatedLine?: number | null;
  extraSuitIds?: readonly string[];
  maxBranches?: number;
}

/** 常规辅助式神批量求解参数。 */
export interface PveAssistOptions {
  /** +15、六星与有效固有首领过滤开关。 */
  maxLevelOnly: boolean;
  sixStarOnly: boolean;
  validInnateOnly: boolean;
  /** 启用的辅助预设编号；空数组或未传时计算全部 18 位。 */
  enabledPresetIds?: readonly string[];
  /** 按方案编号覆盖达标与毕业参考线。 */
  customThresholds?: Readonly<Record<string, { qualified: number; graduated: number }>>;
  /** 单方案搜索分支预算上限，默认 1000000。 */
  maxBranches?: number;
}

/**
 * @file 定义「阵容配置」核心领域契约：多档位、6 槽位编排、御魂条件、战斗流程与跨成员关系。
 */
import type {
  SoulDamageBonusMode,
  SoulMetricKey,
  TaNativeMetricId,
} from '../../../shared/model/soul-metric-catalog';

export type {
  LineupRuleIssue,
  LineupRuleSeverity,
  SlotAccountHealth,
  SpeedOrderItem,
} from './lineup-diagnostics-types';

/** 阵容所属副本或场景分组，覆盖日常、周常、活动与自定义分类。 */
export type LineupCategory = 'souls' | 'pacts' | 'fengmo' | 'guild' | 'event' | 'pvp' | 'custom';
/** 游戏原生阵容助手计算指标编号（1~12）。 */
export type TaMetricId = TaNativeMetricId;
/** 二、四、六号位可选主属性标识。 */
export type SoulMainAttrKey =
  | 'attackRate'
  | 'hpRate'
  | 'defenseRate'
  | 'speed'
  | 'crit'
  | 'critDamage'
  | 'effectHit'
  | 'effectResist';
/** 游戏 `#TA#` 原生两件套属性效果枚举：0攻% 1暴 2爆伤 4命 5抗 6生% 7防%。 */
export type TwoPieceEffectCode = 0 | 1 | 2 | 4 | 5 | 6 | 7;
/** 槽位御魂套装结构模式。 */
export type SoulPatternMode = '4+2' | '4+effect' | 'boss2' | '2+2+2' | 'broken' | 'none';
/** 行动策略（技能锁）：auto=妖术(11)，s1~s4=锁1~4技能，数值保留游戏特殊子技能索引。 */
export type AiSkillPolicy = 'auto' | 's1' | 's2' | 's3' | 's4' | number;
/** 八项基础面板属性键（对齐 `#TA#` 原生属性代码）；百分比类以百分数表示。 */
export type LineupStatKey =
  'attack' | 'hp' | 'defense' | 'speed' | 'crit' | 'critDamage' | 'effectHit' | 'effectResist';
/** 全部 15 项上下限约束支持的属性与组合指标键（百分比类以百分数表示）。 */
export type LineupBoundStatKey = SoulMetricKey;

/** 单条属性或组合指标区间条件，支持双边与单边约束。 */
export interface StatBound {
  /** 目标属性/指标键、下限与上限（null 表示不限）。 */
  readonly stat: LineupBoundStatKey;
  readonly min: number | null;
  readonly max: number | null;
}

/** 额外属性加成（如不见岳加攻、因幡爆伤、契灵或活动 Buff），百分比项使用百分数。 */
export interface ExtraAttrBonus {
  /** 攻%、固攻、暴击、爆伤、生%、固生、防%、固防、速、命中、抵抗共 11 项额外加成。 */
  readonly attackRate?: number;
  readonly attackFlat?: number;
  readonly crit?: number;
  readonly critDamage?: number;
  readonly hpRate?: number;
  readonly hpFlat?: number;
  readonly defenseRate?: number;
  readonly defenseFlat?: number;
  readonly speed?: number;
  readonly effectHit?: number;
  readonly effectResist?: number;
}

/** 单个式神槽位的御魂配装条件，兼容 `#TA#` 原生字段与御魂计算器参数。 */
export interface SlotSoulRequirement {
  /** 是否启用御魂配置与套装结构模式。 */
  readonly enabled: boolean;
  readonly pattern: SoulPatternMode;
  /** 主四件套、副两件套、两件套属性枚举及 2+2+2 第三套。 */
  readonly mainSetId: string | null;
  readonly subSetId: string | null;
  readonly twoPieceEffect: TwoPieceEffectCode | null;
  readonly thirdSetId?: string | null;
  /** 二、四、六号位主属性多选列表。 */
  readonly main2: readonly SoulMainAttrKey[];
  readonly main4: readonly SoulMainAttrKey[];
  readonly main6: readonly SoulMainAttrKey[];
  /** `#TA#` 原生指标编号（1~12）、完整 15 项计算指标、目标评分阈值与最高属性提示。 */
  readonly metricId: TaMetricId;
  readonly calculatorMetric?: SoulMetricKey;
  readonly targetScore: number | null;
  readonly highestStat: LineupStatKey | null;
  /** 伤害类目标的套装/首领对怪增伤口径与狂骨鬼火数（0~8）。 */
  readonly damageBonusMode?: SoulDamageBonusMode;
  readonly kyokotsuOrbs?: number;
  /** 属性上下限条件与额外属性加成。 */
  readonly bounds: readonly StatBound[];
  readonly extra: ExtraAttrBonus;
  /** 仅六星、仅满级(+15)、仅未装备与排除其他启用阵容占用。 */
  readonly sixStarOnly: boolean;
  readonly maxLevelOnly: boolean;
  readonly unequippedOnly?: boolean;
  readonly excludeOccupied?: boolean;
}

/** 单个式神出战槽位配置（槽位 1~5）。 */
export interface ShikigamiSlotConfig {
  /** 槽位标识、式神编号、多号机标签、星级/等级/觉醒/技能等级（按真实技能数）与行动锁。 */
  readonly id: string;
  readonly heroId: number | null;
  readonly alias: string;
  readonly star: number;
  readonly level: number;
  readonly awake: boolean;
  readonly skills: readonly number[];
  readonly aiSkill: AiSkillPolicy;
  /** 御魂配装条件、替代式神编号列表与单卡备注。 */
  readonly soul: SlotSoulRequirement;
  readonly substitutes: readonly number[];
  readonly note: string;
}

/** 阴阳师/英杰及契灵槽位配置（槽位 0）。 */
export interface OnmyojiSlotConfig {
  /** 角色编号、星级、等级、携带技能及等级映射、行动锁。 */
  readonly roleId: number;
  readonly star: number;
  readonly level: number;
  readonly skillIds: readonly number[];
  readonly skillLevels: Readonly<Record<number, number>>;
  readonly aiSkill: AiSkillPolicy;
  /** 推荐契灵编号、绮彩展示偏好、术印列表、基准速度与备注。 */
  readonly hunlingId: number | null;
  readonly hunlingShiny: boolean;
  readonly hunlingMarks: readonly number[];
  readonly speed: number;
  readonly note: string;
}

/** 分波次战斗操作流程节点（参考 onmyoji-flow 节点流）。 */
export interface BattleFlowStep {
  /** 节点标识、波次标题、行动单位槽位、动作、标记、触发条件及操作说明。 */
  readonly id: string;
  readonly wave: string;
  readonly actorSlotId: string;
  readonly action: string;
  readonly targetMark: string;
  readonly condition: string;
  readonly detail: string;
}

/** 跨成员面板/配速关系约束，可直接转换为御魂计算器 TeamRelation。 */
export interface SpeedRelationRule {
  /** 规则标识、左右槽位、属性、比较符、倍率、偏移及说明。 */
  readonly id: string;
  readonly leftSlotId: string;
  readonly rightSlotId: string;
  readonly stat: 'speed' | 'attack' | 'hp' | 'defense' | 'critDamage';
  readonly operator: 'gt' | 'gte' | 'lt' | 'lte';
  readonly scale?: number;
  readonly offset?: number;
  readonly label?: string;
}

/** 导入真实 `#TA#` 长码时透传保留的未解析顶层与槽位尾字段，确保改写重编码最大兼容。 */
export interface TaPreservedMeta {
  /** 顶层键 1 版本、键 6 场景、键 8 扩展类型与字节串、键 9 修订号及额外键。 */
  readonly version?: number;
  readonly sceneId?: number;
  readonly extType?: number;
  readonly extBytesHex?: string;
  readonly revision?: number;
  readonly extraTopEntries?: ReadonlyArray<readonly [number, unknown]>;
  /** 阴阳师与式神槽位原始尾部字段。 */
  readonly onmyojiTail?: readonly unknown[];
  readonly slotTails?: ReadonlyArray<readonly unknown[]>;
}

/** 单个阵容配置档位（如高配速刷 / 中配稳过 / 低配替补）。 */
export interface LineupVariant {
  /** 档位标识、名称、标签、官方长/短码及默认优先复制轨道。 */
  readonly id: string;
  readonly name: string;
  readonly tag: string;
  readonly officialLongCode: string;
  readonly officialShortCode: string;
  readonly preferredCopyTrack: 'long' | 'short';
  /** 阴阳师、5 式神槽位、跨成员关系、战斗流程及 `#TA#` 透传元数据。 */
  readonly onmyoji: OnmyojiSlotConfig;
  readonly slots: readonly ShikigamiSlotConfig[];
  readonly relations: readonly SpeedRelationRule[];
  readonly flowSteps: readonly BattleFlowStep[];
  readonly taPreservedMeta?: TaPreservedMeta | null;
}

/** 本地阵容库中的完整单套阵容文档。 */
export interface LineupDocument {
  /** 文档标识、标题、分类、难度、作者、简介、星标及时间戳。 */
  readonly id: string;
  readonly title: string;
  readonly category: LineupCategory;
  readonly difficulty: number;
  readonly author: string;
  readonly summary: string;
  readonly starred: boolean;
  readonly createdAt: string;
  readonly updatedAt: string;
  /** 当前选中档位标识与全部档位列表。 */
  readonly activeVariantId: string;
  readonly variants: readonly LineupVariant[];
}

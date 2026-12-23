/** @file 定义御魂雷达板块的全局八维、单套装十一维、透明锚点与对比叠加数据结构。 */
import type { SoulRecord } from '../../../shared/types/account-types';
import type { SoulBuckets } from './soul-buckets-types';

/** 套装所属生态分类，用于决定默认动态启用的有效雷达轴。 */
export type RadarSuitEcosystem = 'output' | 'speed_support' | 'control' | 'counter_defense';

/** 账号全局八维雷达轴标识。 */
export type GlobalRadarAxisId =
  | 'raw_speed'
  | 'set_speed'
  | 'pve_output'
  | 'def_hp_spec'
  | 'control_res'
  | 'pure_support'
  | 'high_score_depth'
  | 'embryo_potential';

/** 单套装十一维雷达总表轴标识。 */
export type RadarAxisId =
  | 'speed'
  | 'atk_cdmg'
  | 'def_cdmg'
  | 'hp_cdmg'
  | 'spd_atk_crit'
  | 'spd_hit'
  | 'spd_res'
  | 'pure_atk'
  | 'pure_cdmg'
  | 'single_stat'
  | 'thickness';

/** 单维极值轴对应的具体属性方向。 */
export type SingleStatKind = 'effectHit' | 'effectResist' | 'defense' | 'hp';

/** 雷达顶点计算状态，严格隔离未成套、资料不足与截断，不当作零分短板。 */
export type RadarAxisStatus = 'ok' | 'unformed' | 'insufficient' | 'truncated';

/** 透明分段刻度对应的练度档位。 */
export type RadarTier =
  'below_starter' | 'starter' | 'pass' | 'graduate' | 'top' | 'exceed_top' | 'na';

/** 公开透明的四档基准锚点，分别映射到 25 / 60 / 85 / 100 刻度。 */
export interface RadarAnchors {
  /** 起步线，对应 25 刻度。 */
  starter: number;
  /** 常规达标线，对应 60 刻度。 */
  pass: number;
  /** 毕业线，对应 85 刻度。 */
  graduate: number;
  /** 顶配标杆线，对应 100 刻度；超过记为 100+。 */
  top: number;
  /** 原始物理数值单位。 */
  unit: string;
  /** 口径与参考基础面板说明。 */
  formulaNote: string;
}

/** 0~14 级胚子强化可达性拆分结果（有效腿数与 0~5 手强化严格分离）。 */
export interface RadarEmbryoReachability {
  validLegs: number;
  currentHits: number;
  remainingRolls: number;
  maxReachableHits: number;
  maxTotalEvents: number;
}

/** 仓库中 0~14 级高潜胚子条目，用于虚线潜力外圈与顶点下钻指引。 */
export interface RadarEmbryoCandidate {
  /** 御魂实例编号字符串。 */
  uid: string;
  /** 所属套装编号。 */
  suitId: string;
  /** 所属套装中文名称。 */
  suitName: string;
  /** 1~6 号位。 */
  position: number;
  /** 当前强化等级（0~14）。 */
  strongLevel: number;
  /** 当前命中核心属性的副属性有效腿数（0~4，+0 时即初始有效腿数）。 */
  validLegs: number;
  /** 剩余副属性强化次数 5 - floor(L/3)。 */
  remainingRolls: number;
  /** 强化已中核心属性的手数（0~5，不含初始副属性）。 */
  currentHits: number;
  /** 逐事件枚举得到的强化最多可中核心手数（0~5，不含初始副属性）。 */
  maxReachableHits: number;
  /** 关联的目标雷达轴。 */
  targetAxis: RadarAxisId;
  /** 关键属性中文摘要。 */
  keyAttrSummary: string;
  /** 主属性中文展示文案（例如 `暴击伤害 +14%`）。 */
  mainAttrLabel: string;
  /** 首领御魂固有属性中文展示文案（例如 `攻击加成 +8%`），普通御魂为空。 */
  innateAttrLabel: string | null;
  /** 原始御魂记录引用。 */
  soul: SoulRecord;
}

/** 单套装单个雷达轴的完整求值与下钻结果。 */
export interface RadarAxisResult {
  /** 轴标识。 */
  axisId: RadarAxisId;
  /** 轴展示名称。 */
  label: string;
  /** 是否属于本套装生态的默认动态有效轴。 */
  enabledByDefault: boolean;
  /** 本轴计算与资料完整性状态。 */
  status: RadarAxisStatus;
  /** 非正常状态时的中文原因说明。 */
  statusReason?: string;
  /** 原始物理精确数值，异常态为空。 */
  rawValue: number | null;
  /** 原始数值单位。 */
  unit: string;
  /** 映射后的透明刻度（支持超标杆 100+），异常态为空。 */
  score: number | null;
  /** 叠加仓库 0~14 级高潜胚子后的虚线外圈可达刻度。 */
  potentialScore: number | null;
  /** 潜在可提升刻度差值。 */
  potentialDelta: number;
  /** 当前练度档位。 */
  tier: RadarTier;
  /** 是否超过顶配标杆（显示 100+ 徽章）。 */
  exceededTop: boolean;
  /** 本轴使用的公开基准锚点。 */
  anchors: RadarAnchors;
  /** 构成该维度最优的 6 件御魂或代表性高分件。 */
  pieces: SoulRecord[];
  /** 6 件中最拖后腿的槽位（1~6），无配装时为空。 */
  weakestSlot: number | null;
  /** 本套装在该轴方向上的高收益成品件数。 */
  highScoreCount: number;
  /** 仓库中可冲刺本轴短板的 0~14 级高潜胚子。 */
  embryos: RadarEmbryoCandidate[];
}

/** 单个套装的完整动态多维雷达报告。 */
export interface SuitRadarReport {
  /** 套装编号。 */
  suitId: string;
  /** 规范中文名称。 */
  suitName: string;
  /** 所属生态分类。 */
  ecosystem: RadarSuitEcosystem;
  /** 单维轴指向的具体属性方向。 */
  singleStatKind: SingleStatKind;
  /** 六星 +15 成品总数。 */
  totalSixStar15: number;
  /** 六星 0~14 级胚子总数。 */
  embryoCount: number;
  /** 是否至少覆盖 4 个不同号位可组成四件套。 */
  formed: boolean;
  /** 当前缺失的号位列表（1~6）。 */
  missingSlots: number[];
  /** 缺失有效强化记录的满级件数。 */
  missingRattrCount: number;
  /** 完整十一维结果，界面按默认动态轴或专家全维切换。 */
  axes: RadarAxisResult[];
  /** 本套装默认启用的动态有效轴列表。 */
  defaultAxisIds: RadarAxisId[];
  /** 默认有效轴的透明参考均分，非黑盒总分；无有效轴时为空。 */
  overallProgress: number | null;
}

/** 优势 Top3 / 短板 Top3 亮点条目，支持点击定位到套装与具体弱维。 */
export interface RadarHighlightItem {
  /** 定位的目标套装编号，全局散件项为空。 */
  suitId: string | null;
  /** 目标套装或能力名称。 */
  suitName: string;
  /** 定位的轴标识。 */
  axisId: RadarAxisId | GlobalRadarAxisId;
  /** 轴中文名称。 */
  axisLabel: string;
  /** 透明基准刻度。 */
  score: number;
  /** 原始物理精确值。 */
  rawValue: number;
  /** 原始数值单位。 */
  unit: string;
  /** 档位标识。 */
  tier: RadarTier;
  /** 简短中文说明。 */
  summary: string;
}

/** 账号全局八维单个顶点结果。 */
export interface GlobalRadarAxisResult {
  /** 全局轴标识。 */
  axisId: GlobalRadarAxisId;
  /** 轴中文名称。 */
  label: string;
  /** 顶点状态。 */
  status: RadarAxisStatus;
  /** 异常状态说明。 */
  statusReason?: string;
  /** 原始物理精确值。 */
  rawValue: number | null;
  /** 单位。 */
  unit: string;
  /** 当前刻度（0~100+）。 */
  score: number | null;
  /** 叠加高潜胚子后的可达刻度。 */
  potentialScore: number | null;
  /** 档位标识。 */
  tier: RadarTier;
  /** 是否超过顶配标杆。 */
  exceededTop: boolean;
  /** 公开基准锚点。 */
  anchors: RadarAnchors;
  /** 贡献本轴的代表套装编号，纯散件项为空。 */
  anchorSuitId: string | null;
  /** 代表套装名称。 */
  anchorSuitName: string | null;
  /** 最弱槽位（1~6）。 */
  weakestSlot: number | null;
  /** 代表六件明细。 */
  pieces: SoulRecord[];
  /** 仓库相关高潜胚子。 */
  embryos: RadarEmbryoCandidate[];
}

/** 外部 PVE 面板缓存复用条目，可跳过重复乘积搜索。 */
export interface RadarPveCacheHint {
  /** 按套装编号索引的已算满暴面板缓存。 */
  bySuitId: Readonly<
    Record<
      string,
      {
        /** 已算满暴攻×爆伤面板。 */
        atkCdmg?: number;
        /** 已算满暴防×爆伤面板。 */
        defCdmg?: number;
        /** 对应六件配装。 */
        pieces?: SoulRecord[];
      }
    >
  >;
}

/** 御魂雷达计算可选参数。 */
export interface RadarAnalyzeOptions {
  /** 可选复用的外部 PVE 面板缓存。 */
  pveCache?: RadarPveCacheHint;
  /** 可选复用的公共预分桶索引（传入时跳过全库重复解码）。 */
  buckets?: SoulBuckets;
}

/** 最多三套套装叠加对比输出数据。 */
export interface RadarCompareOverlay {
  /** 参与对比的套装编号列表（最多 3 个）。 */
  suitIds: string[];
  /** 对齐展示的雷达轴列表。 */
  axisIds: RadarAxisId[];
  /** 各套装在对应轴上的明细映射。 */
  series: Array<{
    /** 套装编号。 */
    suitId: string;
    /** 套装名称。 */
    suitName: string;
    /** 按轴标识索引的顶点结果。 */
    axes: Record<RadarAxisId, RadarAxisResult>;
  }>;
}

/** 账号御魂雷达完整分析报告。 */
export interface AccountRadarReport {
  /** 规则与锚点版本号。 */
  ruleVersion: string;
  /** 输入御魂总件数。 */
  totalSouls: number;
  /** 参与计算的六星 +15 成品件数。 */
  sixStar15Count: number;
  /** 参与潜力评估的六星 0~14 级胚子件数。 */
  embryo0to14Count: number;
  /** 因缺正式六件凭证而单独排除的助势件数。 */
  excludedAssistCount: number;
  /** 缺失有效副属性强化记录的满级件数。 */
  missingRattrCount: number;
  /** 缺失单件固有属性的首领御魂件数。 */
  missingSingleAttrCount: number;
  /** 账号全局八维雷达数据。 */
  globalAxes: GlobalRadarAxisResult[];
  /** 自动生成的账号练度画像标签。 */
  profileTags: string[];
  /** 优势 Top3（仅统计有效轴）。 */
  strengths: RadarHighlightItem[];
  /** 短板 Top3（严格排除未成套与资料不足）。 */
  weaknesses: RadarHighlightItem[];
  /** 18 套核心主流套装雷达报告。 */
  coreSuits: SuitRadarReport[];
  /** 全部已持有普通套装雷达报告，供检索与三套叠加对比。 */
  allOwnedSuits: SuitRadarReport[];
}

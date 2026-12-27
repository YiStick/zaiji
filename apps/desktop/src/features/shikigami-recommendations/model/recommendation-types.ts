/**
 * @file 式神推荐领域模型契约，统一统计结果、技能养成建议、账号练度对比及筛选排序类型。
 */
import type { LineupRecommendation } from '../../lineup-recommendations/catalog';
export {
  BLACK_EGG_PRIORITY_LABELS,
  DEFAULT_SHIKIGAMI_FILTERS,
  OWNERSHIP_READINESS_LABELS,
  SHIKIGAMI_CATEGORY_OPTIONS,
  SHIKIGAMI_OWNERSHIP_OPTIONS,
  SHIKIGAMI_RARITY_OPTIONS,
  SHIKIGAMI_SORT_OPTIONS,
  SHIKIGAMI_TIER_META,
  SHIKIGAMI_TIER_ORDER,
} from './recommendation-constants';
export type { ShikigamiOptionItem, ShikigamiTierMeta } from './recommendation-constants';

/** 副本场景分类编号，与阵容推荐目录分类严格一致。 */
export type ShikigamiCategoryId = LineupRecommendation['categoryId'];

/** 面向回归与新玩家的式神养成优先级梯队。 */
export type ShikigamiTier = 'core' | 'high' | 'situational' | 'niche';

/** 式神图鉴稀有度展示值，未知图鉴条目显式标注为未知。 */
export type ShikigamiRarity = 'UR' | 'SP' | 'SSR' | 'SR' | 'R' | 'N' | '未知';

/** 稀有度筛选值，覆盖当前推荐阵容中出现的稀有度与全部分组。 */
export type ShikigamiRarityFilter = 'all' | 'SP' | 'SSR' | 'SR' | 'R';

/** 黑蛋投入优先度；R/SR 及仅需 111 即可上场的式神标记为 none。 */
export type BlackEggPriority = 'none' | 'must' | 'high' | 'medium' | 'low';

/** 账号下单个式神的养成达标状态。 */
export type OwnershipReadiness = 'ready' | 'usable' | 'needs-upgrade' | 'unowned';

/** 按账号养成状态筛选列表时的可选维度。 */
export type OwnershipFilter =
  'all' | 'needs-work' | 'unowned' | 'needs-skill' | 'ready' | 'usable' | 'needs-upgrade';

/** 式神推荐列表的排序键。 */
export type ShikigamiSortKey = 'priority' | 'appearances' | 'categories' | 'low-black-egg';

/** 式神在单个副本场景下的出场统计。 */
export interface ShikigamiCategoryStat {
  /** 场景分类编号。 */
  readonly categoryId: ShikigamiCategoryId;
  /** 场景中文标题。 */
  readonly categoryTitle: string;
  /** 该式神在此场景的出场阵容数。 */
  readonly count: number;
  /** 该场景内已标注成员的有效阵容总数。 */
  readonly categoryTotal: number;
  /** 该式神在此场景内的使用率，范围 0 至 1。 */
  readonly rate: number;
}

/** 式神技能养成门槛与黑蛋消耗建议。 */
export interface ShikigamiSkillRecommendation {
  /** 最低可用技能模板，例如 111、115、X45、X55 或 555。 */
  readonly minimumPattern: string;
  /** 推荐满配技能模板，严格匹配该式神真实技能上限。 */
  readonly targetPattern: string;
  /** 最低可用门槛各槽位等级要求，null 表示该槽位不限（X）。 */
  readonly minimumLevels: readonly (number | null)[];
  /** 推荐满配目标各槽位等级要求，null 表示该槽位不限（X）。 */
  readonly targetLevels: readonly (number | null)[];
  /** 推荐培养星级，常规输出与面板拐为 6 星，纯功能工具人可为 5 星。 */
  readonly recommendedStar: number;
  /** 达到最低可用门槛预计需要投入的黑蛋数；R/SR 为 0。 */
  readonly estimatedBlackEggsMin: number;
  /** 达到推荐满配目标预计需要投入的黑蛋数；R/SR 为 0。 */
  readonly estimatedBlackEggsTarget: number;
  /** 一句话核心养成与黑蛋喂养说明。 */
  readonly summary: string;
  /** 二号机或卡技能保留提示；无特殊保留需求时为 null。 */
  readonly multiCopyNote: string | null;
}

/** 式神在单套推荐阵容中的关联来源信息。 */
export interface ShikigamiLineupReference {
  /** 推荐阵容稳定编号。 */
  readonly lineupId: string;
  /** 推荐阵容标题。 */
  readonly title: string;
  /** 所属场景分类编号。 */
  readonly categoryId: ShikigamiCategoryId;
  /** 所属场景中文标题。 */
  readonly categoryTitle: string;
  /** 阵容原稿难度星级（1 至 6）。 */
  readonly difficulty: number;
  /** 游戏内可直接复制的阵容码。 */
  readonly schemeCode: string;
  /** 阵容原始成员构成文本。 */
  readonly composition: string;
  /** 阵容操作与配速说明原文。 */
  readonly notes: string;
  /** 该式神在此阵容中的行动策略，未注明时默认妖术。 */
  readonly memberAction: string;
  /** 原稿明确注明的技能等级要求，例如「技能 X/4/X」；无注明为 null。 */
  readonly memberSkills: string | null;
  /** 该式神在此阵容中是否仅作为斜线备选位出场。 */
  readonly isAlternative: boolean;
  /** 该阵容中需要同时上场的本式神数量（常规为 1，双号位为 2）。 */
  readonly copyCountInLineup: number;
}

/** 账号快照中单个式神实例的练度摘要。 */
export interface ShikigamiOwnedInstance {
  /** 账号内的式神实例标识，缺失时为 null。 */
  readonly heroUid: string | number | null;
  /** 当前星级，快照缺失时保持 null。 */
  readonly star: number | null;
  /** 当前等级，快照缺失时保持 null。 */
  readonly level: number | null;
  /** 按图鉴技能顺序提取的各槽位等级，缺失技能记录时为 null。 */
  readonly skillLevels: readonly number[] | null;
  /** 用于界面展示的技能等级串（如 1/5/5），缺失时为 null。 */
  readonly skillText: string | null;
}

/** 结合当前账号快照计算的式神拥有与练度缺口结果。 */
export interface ShikigamiOwnershipStatus {
  /** 当前养成达标状态。 */
  readonly status: OwnershipReadiness;
  /** 达标状态中文标签。 */
  readonly statusLabel: string;
  /** 当前账号实际持有的同类型式神数量。 */
  readonly ownedCount: number;
  /** 游戏历史图鉴是否收录过；旧快照缺失 collected_hero_ids 时为 null。 */
  readonly everCollected: boolean | null;
  /** 代表实例（最高练度）的星级，缺失为 null。 */
  readonly bestStar: number | null;
  /** 代表实例的等级，缺失为 null。 */
  readonly bestLevel: number | null;
  /** 代表实例按图鉴顺序排列的技能等级，缺失为 null。 */
  readonly bestSkillLevels: readonly number[] | null;
  /** 代表实例格式化技能文本（如 5/5/5），缺失为 null。 */
  readonly bestSkillText: string | null;
  /** 距离推荐星级还差的星数；星级未知时为 null，已达标为 0。 */
  readonly starGap: number | null;
  /** 距离最低可用技能门槛还差的技能总级数；技能未知时为 null。 */
  readonly minSkillGap: number | null;
  /** 距离推荐满配目标还差的技能总级数；技能未知时为 null。 */
  readonly targetSkillGap: number | null;
  /** 面向玩家展示的养成差距一句话说明。 */
  readonly gapSummary: string;
  /** 账号内全部同类型式神实例摘要，按练度从高到低排列。 */
  readonly instances: readonly ShikigamiOwnedInstance[];
}

/** 单个推荐式神的完整聚合条目。 */
export interface ShikigamiRecommendationItem {
  /** 图鉴式神类型编号，用作稳定 React key。 */
  readonly heroId: string;
  /** 图鉴规范中文名称。 */
  readonly name: string;
  /** 本地图鉴头像地址，缺失为 null。 */
  readonly avatar: string | null;
  /** 式神稀有度。 */
  readonly rarity: ShikigamiRarity;
  /** 是否为联动限定式神。 */
  readonly isCollaboration: boolean;
  /** 本作上线日期，缺失为 null。 */
  readonly releaseDate: string | null;
  /** 出场阵容总数（按唯一阵容去重）。 */
  readonly appearanceCount: number;
  /** 作为固定必选位出场的阵容数。 */
  readonly coreAppearanceCount: number;
  /** 仅作为斜线备选位出场的阵容数。 */
  readonly alternativeOnlyCount: number;
  /** 出场阵容占已标注有效阵容总数的比例，范围 0 至 1。 */
  readonly usageRate: number;
  /** 覆盖的副本场景分类数量（1 至 6）。 */
  readonly categoryCount: number;
  /** 各覆盖场景的出场统计，按出场数降序排列。 */
  readonly categoryStats: readonly ShikigamiCategoryStat[];
  /** 需要同时上场两只及以上本式神的阵容数。 */
  readonly multiCopyLineupCount: number;
  /** 养成推荐优先级梯队。 */
  readonly tier: ShikigamiTier;
  /** 养成梯队中文标签。 */
  readonly tierLabel: string;
  /** 养成梯队业务说明。 */
  readonly tierSummary: string;
  /** 综合推荐排序得分，用于默认排序。 */
  readonly priorityScore: number;
  /** 黑蛋投入优先级。 */
  readonly blackEggPriority: BlackEggPriority;
  /** 黑蛋投入优先级中文标签。 */
  readonly blackEggLabel: string;
  /** 式神定位标签列表，如增伤、打火、群攻输出。 */
  readonly roleTags: readonly string[];
  /** 技能门槛与黑蛋养成建议。 */
  readonly skillRecommendation: ShikigamiSkillRecommendation;
  /** 该式神参与的全部推荐阵容来源，按分类与难度排序。 */
  readonly lineups: readonly ShikigamiLineupReference[];
  /** 当前账号练度对比结果；未读取账号或快照缺少式神列表时为 null。 */
  readonly ownership: ShikigamiOwnershipStatus | null;
}

/** 式神推荐页的筛选与排序输入条件。 */
export interface ShikigamiRecommendationFilters {
  /** 搜索关键词，匹配式神名、简称、定位标签、养成说明及关联阵容名。 */
  readonly query: string;
  /** 养成梯队筛选。 */
  readonly tier: ShikigamiTier | 'all';
  /** 覆盖场景筛选。 */
  readonly category: ShikigamiCategoryId | 'all';
  /** 稀有度筛选。 */
  readonly rarity: ShikigamiRarityFilter;
  /** 账号养成状态筛选。 */
  readonly ownership: OwnershipFilter;
  /** 列表排序方式。 */
  readonly sortBy: ShikigamiSortKey;
}

/** 关联账号快照后的式神养成总览计数。 */
export interface ShikigamiAccountSummary {
  /** 已持有的推荐式神种类数。 */
  readonly ownedCount: number;
  /** 已达推荐目标的式神数。 */
  readonly readyCount: number;
  /** 已达可用门槛但未满配的式神数。 */
  readonly usableCount: number;
  /** 已持有但未达可用门槛的待培养式神数。 */
  readonly needsUpgradeCount: number;
  /** 账号尚未持有的推荐式神数。 */
  readonly unownedCount: number;
  /** 核心必养梯队中已持有的式神数。 */
  readonly coreOwnedCount: number;
  /** 核心必养梯队中已达标的式神数。 */
  readonly coreReadyCount: number;
  /** 核心必养梯队的式神总数。 */
  readonly coreTotalCount: number;
}

/** 页面顶部总览区的全量统计指标。 */
export interface ShikigamiRecommendationOverview {
  /** 阵容推荐目录收录的全部阵容套数。 */
  readonly totalLineupCount: number;
  /** 包含明确成员构成的有效统计阵容套数。 */
  readonly analyzedLineupCount: number;
  /** 未标注成员构成（仅含阵容码）的阵容套数。 */
  readonly unannotatedLineupCount: number;
  /** 统计到的唯一推荐式神总数。 */
  readonly totalShikigamiCount: number;
  /** 各养成梯队分别包含的式神数量。 */
  readonly tierCounts: Readonly<Record<ShikigamiTier, number>>;
  /** 当前是否关联了包含式神列表且无读取报错的有效账号快照。 */
  readonly accountLinked: boolean;
  /** 关联账号时的练度汇总；未关联账号或式神域读取失败时为 null。 */
  readonly accountSummary: ShikigamiAccountSummary | null;
  /** 当前快照式神域的显式读取失败原因（来自 `snapshot.errors.heroes`），正常或未读时为 null。 */
  readonly heroesReadError?: string | null;
  /** 是否存在已选中角色快照但尚未勾选读取 `heroes` 域的局部未读态。 */
  readonly heroesUnreadInSnapshot?: boolean;
}

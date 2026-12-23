/** @file 御魂爆率与刷取建议模块的类型契约，供数据表、纯计算与界面组件共享。 */
import type { CalendarWeekday } from './calendar-week';

/** 玩家本周刷取目标速配档位标识。 */
export type DropRateGoalId = 'all' | 'six-star' | 'scatter-speed' | 'weekly-compact' | 'event-999';

/** 爆率指标展示口径：每百体产出六星数或单六星消耗体力。 */
export type DropRateMetricMode = 'per100' | 'staminaPerSix';

/** 优先刷取条目的分层归属：周常、限时活动或日常主力。 */
export type DropRateTier = 'weekly' | 'limited' | 'daily';

/** 决策卡片角标语义色调。 */
export type DropRateBadgeTone = 'exchange' | 'floor' | 'book' | 'pending';

/** 预算试算项分段颜色语义键，由样式层映射到主题变量。 */
export type WeeklyBudgetTone = 'main' | 'info' | 'success' | 'warn' | 'secondary' | 'muted';

/** 目标速配筛选下的卡片/副本匹配状态。 */
export type DropRateMatchState = 'neutral' | 'recommended' | 'muted';

/** 常驻魂本双轨横评的副本分组标识。 */
export type DropRateDungeonGroupId = 'hun-shi' | 'hun-yu' | 'hun-tu' | 'hun-wang' | 'rishi-rilun';

/** 可参与指标切换格式化的基础数值结构。 */
export interface DropRateMetricFields {
  /** 每 100 体力六星产出文案，如「7.69–8.33」「约 3.47」「待核实」。 */
  readonly per100Label: string;
  /** 平均每个六星消耗体力文案，如「12–13」「约 28.8」「待核实」。 */
  readonly staminaPerSixLabel: string;
  /** 是否因缺少公开可靠均值而保留待核实状态。 */
  readonly isPending?: boolean;
}

/** 优先刷取清单条目（含四大周常、限时高收益活动与普通月活 300）。 */
export interface DropRatePriorityItem extends DropRateMetricFields {
  /** 条目稳定标识，用于目标速配匹配与列表键。 */
  readonly id: string;
  /** 所属优先级分层。 */
  readonly tier: DropRateTier;
  /** 副本或活动显示名称。 */
  readonly name: string;
  /** 副标题，交代口径前提或视频档位。 */
  readonly subtitle: string;
  /** 右上角口径徽章文案。 */
  readonly badgeLabel: string;
  /** 右上角口径徽章语义色调。 */
  readonly badgeTone: DropRateBadgeTone;
  /** 是否属于高产出前列项，用于指标强调显示。 */
  readonly isTopEfficiency?: boolean;
  /** 每 100 体力六星产出下限；待核实项为 null。 */
  readonly per100Min: number | null;
  /** 每 100 体力六星产出上限；待核实项为 null。 */
  readonly per100Max: number | null;
  /** 单六星消耗体力下限（单位：体力）；待核实项为 null。 */
  readonly staminaPerSixMin: number | null;
  /** 单六星消耗体力上限（单位：体力）；待核实项为 null。 */
  readonly staminaPerSixMax: number | null;
  /** 额度或副产物行标题。 */
  readonly quotaLabel: string;
  /** 额度或副产物行说明。 */
  readonly quotaValue: string;
  /** 体力消耗行标题。 */
  readonly staminaLabel: string;
  /** 体力消耗行说明。 */
  readonly staminaValue: string;
  /** 底部决策提醒文案。 */
  readonly tip: string;
  /** 推荐联动查看每日御魂日历的北京星期列表（如永生之海周一/周五）。 */
  readonly recommendedWeekdays?: readonly CalendarWeekday[];
  /** 日历联动跳转按钮文案。 */
  readonly calendarJumpLabel?: string;
}

/** 常驻魂本单档实测条目（共 9 档，含花车与无花车拆分支）。 */
export interface DropRateDungeonItem extends DropRateMetricFields {
  /** 档位稳定标识。 */
  readonly id: string;
  /** 所属双轨副本分组标识。 */
  readonly groupId: DropRateDungeonGroupId;
  /** 副本与加成状态完整名称。 */
  readonly name: string;
  /** 是否处于花车 4+1 增益状态。 */
  readonly hasCart: boolean;
  /** 双轨行左侧短标签，如「有花车 4+1」「无花车含痴」「常态周加成」。 */
  readonly trackLabel: string;
  /** 对应空相面灵气 2026 总表档位。 */
  readonly tierLabel: string;
  /** 每 100 体力六星产出代表值，用于条形图长度计算。 */
  readonly per100Mid: number;
  /** 单六星消耗体力代表值（单位：体力），用于省体效率换算。 */
  readonly staminaPerSixMid: number;
  /** 是否属于原视频图 55 核正独立拆出的魂十常态项。 */
  readonly isCorrectedSplit?: boolean;
  /** 是否处于四档低收益区间，用于弱化条形样式。 */
  readonly isLowTier?: boolean;
  /** 核验明细与刷取条件摘要。 */
  readonly conditionNote: string;
  /** 推荐结论短句。 */
  readonly verdict: string;
}

/** 常驻魂本双轨对比分组元信息（将 9 档条目聚合为 5 组对比行）。 */
export interface DropRateDungeonTrackMeta {
  /** 副本分组标识。 */
  readonly groupId: DropRateDungeonGroupId;
  /** 分组展示标题，如「魂十 · 八岐大蛇十层」。 */
  readonly name: string;
  /** 分组御魂池与特点简述。 */
  readonly desc: string;
  /** 分组综合刷取建议，含副产品与绘卷注意事项。 */
  readonly verdict: string;
  /** 核正拆分角标文案，仅常态魂十所在分组提供。 */
  readonly correctedBadge?: string;
}

/** 双轨可视化渲染使用的已分组魂本结构。 */
export interface DropRateDungeonTrackGroup extends DropRateDungeonTrackMeta {
  /** 有花车 4+1 档位条目；无花车轨道的日蚀/日轮为 null。 */
  readonly cartItem: DropRateDungeonItem | null;
  /** 无花车常态或常态周加成档位条目。 */
  readonly normalItem: DropRateDungeonItem;
}

/** 玩家目标速配方案定义。 */
export interface DropRateGoalPreset {
  /** 目标标识。 */
  readonly id: DropRateGoalId;
  /** 筛选按钮展示文案。 */
  readonly label: string;
  /** 策略横幅右侧标签。 */
  readonly tag: string;
  /** 策略建议加粗前缀。 */
  readonly summaryLead: string;
  /** 策略建议正文。 */
  readonly summaryBody: string;
  /** 匹配的优先刷取条目 ID 列表。 */
  readonly matchedPriorityIds: readonly string[];
  /** 匹配的常驻魂本条目 ID 列表。 */
  readonly matchedDungeonIds: readonly string[];
  /** 匹配的常驻魂本分组 ID 列表。 */
  readonly matchedDungeonGroupIds: readonly DropRateDungeonGroupId[];
}

/** 每周周常预算试算勾选项。 */
export interface WeeklyBudgetOption {
  /** 勾选项稳定标识。 */
  readonly id: string;
  /** 勾选项名称。 */
  readonly name: string;
  /** 每周消耗体力下限（单位：体力）。 */
  readonly staminaMin: number;
  /** 每周消耗体力上限（单位：体力）。 */
  readonly staminaMax: number;
  /** 预计每周产出六星御魂数量（保守值或均值；待核实项记 0）。 */
  readonly estimatedSixStars: number;
  /** 是否默认纳入四项周常基础预算。 */
  readonly defaultSelected: boolean;
  /** 是否属于可选附加试算项（虚线样式区隔）。 */
  readonly isOptionalExtra: boolean;
  /** 是否包含六星均值待核实项（真·八岐大蛇）。 */
  readonly isPendingSixStar?: boolean;
  /** 堆叠占比条颜色语义键。 */
  readonly tone: WeeklyBudgetTone;
  /** 口径补充说明（如 300 契忆预算分开计算）。 */
  readonly note: string;
}

/** 每周预算试算结果的分段占比项。 */
export interface WeeklyBudgetSegment {
  /** 对应勾选项标识。 */
  readonly id: string;
  /** 对应勾选项名称。 */
  readonly name: string;
  /** 占比条宽度百分比（0–100）。 */
  readonly widthPercent: number;
  /** 颜色语义键。 */
  readonly tone: WeeklyBudgetTone;
}

/** 每周预算实时试算汇总结果。 */
export interface WeeklyBudgetSummary {
  /** 选中项合计消耗体力下限（单位：体力/周）。 */
  readonly staminaMin: number;
  /** 选中项合计消耗体力上限（单位：体力/周）。 */
  readonly staminaMax: number;
  /** 格式化后的体力区间文本，如「2,160–2,260」。 */
  readonly staminaRangeLabel: string;
  /** 选中项可量化六星产出合计。 */
  readonly estimatedSixStars: number;
  /** 格式化后的六星产出提示文案。 */
  readonly sixStarLabel: string;
  /** 已选项中是否包含六星均值待核实的真·八岐大蛇。 */
  readonly hasPendingSixStar: boolean;
  /** 当前已勾选项目数量。 */
  readonly selectedCount: number;
  /** 堆叠占比条分段列表。 */
  readonly segments: readonly WeeklyBudgetSegment[];
}

/** 指标口径切换后的格式化结果。 */
export interface FormattedDropRateMetric {
  /** 主指标数值文本。 */
  readonly primaryValue: string;
  /** 主指标单位；待核实项为空字符串。 */
  readonly primaryUnit: string;
  /** 辅助对照指标文案。 */
  readonly secondaryText: string;
}

/** 常见御魂刷取误区快检条目。 */
export interface DropRatePitfall {
  /** 条目稳定标识。 */
  readonly id: string;
  /** 序号标签，如「1.」。 */
  readonly indexLabel: string;
  /** 误区纠偏标题。 */
  readonly title: string;
  /** 简明数据依据说明。 */
  readonly detail: string;
}

/** 完整口径说明弹窗的单节内容。 */
export interface DropRateGuideSection {
  /** 章节稳定标识。 */
  readonly id: string;
  /** 两位章节编号，如「01」。 */
  readonly number: string;
  /** 章节标题。 */
  readonly title: string;
  /** 章节段落列表。 */
  readonly paragraphs: readonly string[];
}

/** 核验引用的 B 站实测视频条目。 */
export interface DropRateSourceVideo {
  /** B 站稿件 BV 号。 */
  readonly bvid: string;
  /** 完整视频标题。 */
  readonly title: string;
  /** 侧栏卡片使用的精简标题。 */
  readonly shortTitle: string;
  /** 发布日期（YYYY-MM-DD，北京时间）。 */
  readonly publishedAt: string;
  /** B 站视频公开链接。 */
  readonly url: string;
  /** 配套 B 站专栏/图文笔记编号，无则省略。 */
  readonly noteCode?: string;
  /** 配套专栏公开链接，无则省略。 */
  readonly noteUrl?: string;
  /** 关键时间点或核心实测样本说明。 */
  readonly summary: string;
  /** 是否属于本页核心主参考视频（2026 / 2024 两支）。 */
  readonly isPrimary: boolean;
}

/** 作者致谢、头像资源与合规免责信息。 */
export interface DropRateAttribution {
  /** 对应博主推荐模块中的作者标识。 */
  readonly creatorId: string;
  /** 作者显示名称。 */
  readonly creatorName: string;
  /** B 站用户 UID。 */
  readonly uid: string;
  /** 作者定位副标题。 */
  readonly tagline: string;
  /** 作者 B 站个人空间公开链接。 */
  readonly spaceUrl: string;
  /** 本地公开头像资源路径，需经共享图片组件加载。 */
  readonly avatarPath: string;
  /** 致谢摘要文案。 */
  readonly creditSummary: string;
  /** 原视频鸣谢的社区实测数据贡献者名单。 */
  readonly communityCredits: readonly string[];
  /** 页面底部统一免责注脚。 */
  readonly footnote: string;
  /** 口径说明弹窗顶部导语。 */
  readonly guideLead: string;
  /** 常驻魂本单刷警示与核正拆分说明。 */
  readonly soloWarning: string;
}

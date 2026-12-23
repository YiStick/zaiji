/** @file 博主推荐的静态档案、多平台核验状态与筛选排序契约，纯类型定义无运行时依赖。 */

/** 博主主攻与兼顾的三大玩法赛道。 */
export type CreatorCategory = 'pve' | 'pvp' | 'guild';

/** 赛道筛选值，all 表示聚合全部赛道。 */
export type CreatorCategoryFilter = 'all' | CreatorCategory;

/** 收录的四大公开社交与视频平台。 */
export type CreatorPlatform = 'bilibili' | 'douyin' | 'xiaohongshu' | 'weibo';

/** 平台筛选值，all 表示不限平台。 */
export type CreatorPlatformFilter = 'all' | CreatorPlatform;

/** 列表排序方式：默认推荐序、已核实直链优先、已收藏优先。 */
export type CreatorSortMode = 'default' | 'verified-links' | 'favorites-first';

/** 本客户端内可直接跳转关联资料的页面标识。 */
export type CreatorRepoSection = 'soul-discard' | 'lineup-recommendations';

/** 博主与本客户端已有内置模块的关联入口。 */
export interface CreatorRepoLink {
  /** 目标页面导航标识，仅允许指向已收录资料页。 */
  readonly section: CreatorRepoSection;
  /** 卡片与详情页展示的中文关联说明。 */
  readonly label: string;
}

/** 四大主平台之外已核实的补充外部主页或公共合集入口。 */
export interface CreatorExtraLink {
  /** 入口显示名称，如网易大神主页或公共合集。 */
  readonly label: string;
  /** 经核实的完整 HTTPS 地址。 */
  readonly url: string;
}

/** 已实名交叉核验的平台主页直链信息。 */
export interface VerifiedPlatformEntry {
  /** 核验状态：已拿到可直达主页 URL。 */
  readonly status: 'verified';
  /** 该平台展示昵称或账号标识。 */
  readonly handle: string;
  /** 经实名核验的完整 HTTPS 主页地址。 */
  readonly url: string;
  /** 可选补充说明，如粉丝规模、抖音号或账号区分提示。 */
  readonly note?: string;
}

/** 仅确认平台昵称或 ID、尚未获取稳定主页直链的兜底信息。 */
export interface NicknamePlatformEntry {
  /** 核验状态：仅确认昵称，不编造直链 URL。 */
  readonly status: 'nickname';
  /** 该平台展示昵称或检索标识。 */
  readonly handle: string;
  /** 用于站内搜索跳转的精准关键词；缺省时回退使用 handle。 */
  readonly searchQuery?: string;
  /** 可选补充说明，如直播间号、抖音号或复核提示。 */
  readonly note?: string;
}

/** 单个平台账号的核验记录联合类型。 */
export type CreatorPlatformEntry = VerifiedPlatformEntry | NicknamePlatformEntry;

/** 博主在四大平台的入驻映射；未确认入驻的平台直接省略对应键。 */
export type CreatorPlatformMap = Readonly<Partial<Record<CreatorPlatform, CreatorPlatformEntry>>>;

/** 单个活跃博主的完整档案数据。 */
export interface CreatorProfile {
  /** 稳定且全局唯一的英文短标识，用于列表键与收藏持久化。 */
  readonly id: string;
  /** 主展示昵称。 */
  readonly name: string;
  /** 历史曾用名、别称或跨平台简称，参与搜索匹配。 */
  readonly aliases?: readonly string[];
  /** 已核验的本地静态头像逻辑路径（如 /assets/creators/shujiang.png）；缺失时降级为首字徽章。 */
  readonly avatar?: string;
  /** 头像来源平台标识，用于无障碍说明与详情提示。 */
  readonly avatarSource?: CreatorPlatform;
  /** 核心主攻赛道。 */
  readonly primaryCategory: CreatorCategory;
  /** 兼顾产出的其他赛道；未兼顾时省略。 */
  readonly secondaryCategories?: readonly CreatorCategory[];
  /** 一句话定位标签，如分段、专长或角色身份。 */
  readonly roleLabel: string;
  /** 内容特色与适用人群简介。 */
  readonly summary: string;
  /** 玩法场景与体系关键词标签。 */
  readonly tags: readonly string[];
  /** 2024–2026 近两年持续活跃的核查依据。 */
  readonly activeEvidence: string;
  /** 四大平台账号核验映射。 */
  readonly platforms: CreatorPlatformMap;
  /** 与客户端御魂整理或阵容推荐模块的联动入口。 */
  readonly repoLinks?: readonly CreatorRepoLink[];
  /** 四大主平台之外已核实的补充主页或合集链接。 */
  readonly extraLinks?: readonly CreatorExtraLink[];
  /** 温和中性的社区参考提示，用于提醒交叉核对配置。 */
  readonly communityNote?: string;
}

/** 赛道的展示名称与说明元数据。 */
export interface CreatorCategoryMeta {
  /** 赛道标识。 */
  readonly id: CreatorCategory;
  /** 完整中文名称。 */
  readonly label: string;
  /** 紧凑分段按钮与角标短文案。 */
  readonly shortLabel: string;
  /** 赛道覆盖玩法的简短说明。 */
  readonly description: string;
}

/** 平台的展示名称与合法直链域名白名单元数据。 */
export interface CreatorPlatformMeta {
  /** 平台标识。 */
  readonly id: CreatorPlatform;
  /** 中文平台名称。 */
  readonly label: string;
  /** 紧凑胶囊短名称。 */
  readonly shortLabel: string;
  /** 该平台已核实直链允许匹配的域名列表。 */
  readonly verifiedHosts: readonly string[];
}

/** 页面当前的筛选与排序条件。 */
export interface CreatorFilterState {
  /** 当前选中的赛道分类。 */
  readonly category: CreatorCategoryFilter;
  /** 选中具体赛道时，是否仅展示主攻该赛道的博主。 */
  readonly primaryOnly: boolean;
  /** 当前选中的平台过滤项。 */
  readonly platform: CreatorPlatformFilter;
  /** 高频玩法场景快捷词；空字符串表示未启用。 */
  readonly scene: string;
  /** 自由搜索关键词，支持空格分隔多词匹配。 */
  readonly query: string;
  /** 是否仅展示用户已收藏的博主。 */
  readonly favoritesOnly: boolean;
  /** 当前结果排序模式。 */
  readonly sort: CreatorSortMode;
}

/** 各赛道筛选维度下的动态计数映射。 */
export type CreatorCategoryCounts = Readonly<Record<CreatorCategoryFilter, number>>;

/** 各平台筛选维度下的动态计数映射。 */
export type CreatorPlatformCounts = Readonly<Record<CreatorPlatformFilter, number>>;

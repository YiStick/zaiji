/** @file 定义游戏资产式神页签总览视图的分类常量、统计项、预警分组与卡片数据结构。 */

/** 资产页式神总览支持的全部式神分类（联动独立于 SSR/SR/R，呱太独立于 N）。 */
export type HeroOverviewCategory = 'UR' | 'SP' | 'SSR' | '联动' | 'SR' | 'R' | 'N' | '呱';

/** 顶部统计栏展示的 7 项式神图鉴分类顺序。 */
export const TOP_RARITY_CATEGORIES: readonly HeroOverviewCategory[] = [
  'UR',
  'SP',
  'SSR',
  '联动',
  'SR',
  'R',
  'N',
];

/** 「检测到被分解的式神」覆盖的高阶与联动分类。 */
export const DECOMPOSED_CATEGORIES: readonly HeroOverviewCategory[] = ['UR', 'SP', 'SSR', '联动'];

/** 「图鉴未收录」与下方卡片分组覆盖的全部图鉴分类顺序（不含素材达摩）。 */
export const ALL_OVERVIEW_CATEGORIES: readonly HeroOverviewCategory[] = [
  'UR',
  'SP',
  'SSR',
  '联动',
  'SR',
  'R',
  'N',
  '呱',
];

/** 各类别在顶部统计、预警标签与分组标题中的文案配置。 */
export const HERO_CATEGORY_META: Readonly<
  Record<HeroOverviewCategory, { readonly label: string; readonly sectionTitle: string }>
> = {
  UR: { label: 'UR', sectionTitle: 'UR 式神' },
  SP: { label: 'SP', sectionTitle: 'SP 式神' },
  SSR: { label: 'SSR', sectionTitle: 'SSR 式神' },
  联动: { label: '联动', sectionTitle: '联动式神' },
  SR: { label: 'SR', sectionTitle: 'SR 式神' },
  R: { label: 'R卡', sectionTitle: 'R 式神' },
  N: { label: 'N卡', sectionTitle: 'N 式神' },
  呱: { label: '呱', sectionTitle: '呱太' },
};

/** 鬼武达摩解锁展示所需的最低累计签到天数。 */
export const GUIWU_UNLOCK_SIGN_DAYS = 1500;

/** 诚实数据状态：区分已就绪、未读取与读取失败。 */
export type HeroOverviewDataState = 'ready' | 'unread' | 'failed';

/** 顶部稀有度/联动图鉴统计项。 */
export interface RarityStatItem {
  /** 对应的式神分类键。 */
  readonly category: HeroOverviewCategory;
  /** 顶部展示文案（如 UR / R卡 / N卡）。 */
  readonly label: string;
  /** 历史图鉴已收录种类数；图鉴未读取或失败时为空。 */
  readonly collected: number | null;
  /** 本地图鉴中该分类总种类数。 */
  readonly total: number;
  /** 是否已完成该分类全收录。 */
  readonly complete: boolean;
  /** 当前持有的去重种类数；式神未读取或失败时为空。 */
  readonly ownedKinds: number | null;
}

/** 顶部达摩统计项（含条件展示的鬼武达摩星级）。 */
export interface DarumaStatItem {
  /** 达摩式神编号（411/499/412/413/410）。 */
  readonly heroId: string;
  /** 统计卡片名称。 */
  readonly label: string;
  /** 达摩原版头像逻辑地址。 */
  readonly avatar: string | null;
  /** 主展示值（数量、星级、未持有、未读取或读取失败）。 */
  readonly valueText: string;
  /** 可选副说明（如鬼武达摩本轮签到进度）。 */
  readonly detailText: string | null;
  /** 数值是否处于可用状态（用于区分主色与弱化色）。 */
  readonly available: boolean;
}

/** 预警面板内按分类归组的式神名称列表。 */
export interface HeroAlertGroup {
  /** 分类键。 */
  readonly category: HeroOverviewCategory;
  /** 分类短标。 */
  readonly label: string;
  /** 该分类下按上线顺序倒序排列的式神条目。 */
  readonly heroes: readonly { readonly heroId: string; readonly name: string }[];
}

/** 下方分组卡片网格中的单张式神数据。 */
export interface HeroOverviewCardItem {
  /** 式神类型编号。 */
  readonly heroId: string;
  /** 式神名称。 */
  readonly name: string;
  /** 式神头像逻辑地址。 */
  readonly avatar: string | null;
  /** 当前持有只数。 */
  readonly count: number;
  /** 代表实例的技能等级数组；缺失时为空。 */
  readonly skillLevels: readonly number[] | null;
  /** 是否已满技能（用于高亮技能胶囊）。 */
  readonly skillsMaxed: boolean;
  /** 无技能数组时的诚实文本。 */
  readonly skillText: string | null;
  /** 正式上线日期（YYYY-MM-DD），未知时为空。 */
  readonly releaseDate: string | null;
  /** 所属总览分类。 */
  readonly category: HeroOverviewCategory;
}

/** 下方按分类聚合的式神卡片分组。 */
export interface HeroOverviewSection {
  /** 分类键。 */
  readonly category: HeroOverviewCategory;
  /** 分组标题（如 SP 式神）。 */
  readonly title: string;
  /** 当前持有种类数。 */
  readonly ownedKinds: number;
  /** 图鉴该分类总种类数。 */
  readonly totalKinds: number;
  /** 当前持有总只数。 */
  readonly ownedCopies: number;
  /** 当前未持有种类数（totalKinds - ownedKinds）。 */
  readonly missingKinds: number;
  /** 按上线日期倒序排列的当前持有式神卡片列表。 */
  readonly items: readonly HeroOverviewCardItem[];
}

/** 式神总览页签的完整视图模型。 */
export interface HeroOverviewModel {
  /** 式神实例数据读取状态。 */
  readonly heroesState: HeroOverviewDataState;
  /** 历史图鉴数据读取状态。 */
  readonly collectionState: HeroOverviewDataState;
  /** 顶部 7 项稀有度/联动图鉴统计。 */
  readonly rarityStats: readonly RarityStatItem[];
  /** 顶部达摩数量与条件展示的鬼武达摩星级。 */
  readonly darumaStats: readonly DarumaStatItem[];
  /** 检测到被分解的式神（仅 UR/SP/SSR/联动）。 */
  readonly decomposed: {
    readonly total: number;
    readonly groups: readonly HeroAlertGroup[];
  };
  /** 图鉴未收录式神（全部图鉴稀有度）。 */
  readonly uncollected: {
    readonly total: number;
    readonly groups: readonly HeroAlertGroup[];
  };
  /** 下方各分类当前持有式神分组。 */
  readonly sections: readonly HeroOverviewSection[];
}

/**
 * @file 式神推荐页面的梯队定义、筛选选项、排序选项与默认筛选条件常量。
 */
import type {
  BlackEggPriority,
  OwnershipFilter,
  OwnershipReadiness,
  ShikigamiCategoryId,
  ShikigamiRarityFilter,
  ShikigamiRecommendationFilters,
  ShikigamiSortKey,
  ShikigamiTier,
} from './recommendation-types';

/** 筛选或排序下拉选项的通用展示结构。 */
export interface ShikigamiOptionItem<T extends string> {
  /** 稳定枚举值。 */
  readonly value: T;
  /** 面向用户的中文展示文案。 */
  readonly label: string;
}

/** 单个养成梯队的中文标签与业务说明。 */
export interface ShikigamiTierMeta {
  /** 梯队短标题，用于徽标与筛选标签。 */
  readonly label: string;
  /** 面向回归与新玩家的养成优先级说明。 */
  readonly description: string;
}

/** 养成梯队的标准展示顺序，从最高优先级向可选补位排列。 */
export const SHIKIGAMI_TIER_ORDER: readonly ShikigamiTier[] = [
  'core',
  'high',
  'situational',
  'niche',
];

/** 各养成梯队的中文文案与定位说明。 */
export const SHIKIGAMI_TIER_META: Readonly<Record<ShikigamiTier, ShikigamiTierMeta>> = {
  core: {
    label: '核心必养',
    description: '横跨 4 类以上副本且出场 ≥15 次的人权基石，回归与新手应优先补齐。',
  },
  high: {
    label: '高频推荐',
    description: '多场景常客或高性价比工具人，补齐后可覆盖绝大多数日常与活动阵容。',
  },
  situational: {
    label: '场景补强',
    description: '在契灵、极逢魔或道馆等特定副本中表现突出，按自身主攻玩法补养。',
  },
  niche: {
    label: '特定阵容可选',
    description: '仅在个别特化、冲榜或联动阵容中出场，前期可暂缓投入黑蛋。',
  },
};

/** 黑蛋投入优先级的中文展示标签。 */
export const BLACK_EGG_PRIORITY_LABELS: Readonly<Record<BlackEggPriority, string>> = {
  none: '免黑蛋',
  must: '优先满技',
  high: '高优先',
  medium: '按需喂养',
  low: '暂缓投入',
};

/** 账号练度状态的中文展示标签。 */
export const OWNERSHIP_READINESS_LABELS: Readonly<Record<OwnershipReadiness, string>> = {
  ready: '已达标',
  usable: '可用待满配',
  'needs-upgrade': '待培养',
  unowned: '未拥有',
};

/** 副本场景筛选选项，顺序与阵容推荐分类一致。 */
export const SHIKIGAMI_CATEGORY_OPTIONS: readonly ShikigamiOptionItem<
  ShikigamiCategoryId | 'all'
>[] = [
  { value: 'all', label: '全部场景' },
  { value: 'souls', label: '御魂副本' },
  { value: 'pacts', label: '契灵副本' },
  { value: 'daily', label: '日常副本' },
  { value: 'weekly', label: '周常副本' },
  { value: 'guild-casual', label: '僵尸寮活动' },
  { value: 'guild-ranked', label: '顺位寮活动' },
];

/** 稀有度筛选选项，覆盖阵容推荐中实际出现的全部稀有度。 */
export const SHIKIGAMI_RARITY_OPTIONS: readonly ShikigamiOptionItem<ShikigamiRarityFilter>[] = [
  { value: 'all', label: '全部稀有度' },
  { value: 'SP', label: 'SP' },
  { value: 'SSR', label: 'SSR' },
  { value: 'SR', label: 'SR' },
  { value: 'R', label: 'R' },
];

/** 账号养成状态筛选选项，未读取账号时由页面按需置灰或隐藏。 */
export const SHIKIGAMI_OWNERSHIP_OPTIONS: readonly ShikigamiOptionItem<OwnershipFilter>[] = [
  { value: 'all', label: '全部状态' },
  { value: 'needs-work', label: '待补强' },
  { value: 'unowned', label: '未拥有' },
  { value: 'needs-skill', label: '待补技能' },
  { value: 'ready', label: '已达标' },
  { value: 'usable', label: '可用待满配' },
  { value: 'needs-upgrade', label: '待培养' },
];

/** 列表排序方式选项。 */
export const SHIKIGAMI_SORT_OPTIONS: readonly ShikigamiOptionItem<ShikigamiSortKey>[] = [
  { value: 'priority', label: '推荐梯队（同级时间倒序）' },
  { value: 'appearances', label: '出场次数最多' },
  { value: 'categories', label: '覆盖场景最广' },
  { value: 'low-black-egg', label: '低黑蛋门槛优先' },
];

/** 初始默认筛选与排序条件。 */
export const DEFAULT_SHIKIGAMI_FILTERS: ShikigamiRecommendationFilters = {
  query: '',
  tier: 'all',
  category: 'all',
  rarity: 'all',
  ownership: 'all',
  sortBy: 'priority',
};

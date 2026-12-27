/** @file 成就与角色空间徽章的静态目录整合、排序及条件筛选纯函数。 */
import badge1 from '../../../shared/catalog/data/badges/badges-1.json';
import badge2 from '../../../shared/catalog/data/badges/badges-2.json';
import badge3 from '../../../shared/catalog/data/badges/badges-3.json';
import type { AccountSnapshot, BadgeRecord } from '../../../shared/types/account-types';

/** 成就条目类型（直接复用快照定义）。 */
type HonorAchievement = NonNullable<AccountSnapshot['achievements']>[number];

/** 用户关注的召唤与秘闻成就固定阶梯顺序（非酋/非洲 100→500 递进，末位为秘闻制霸）。 */
export const HONOR_ACHIEVEMENT_ORDER = [235, 236, 237, 238, 239, 31004] as const;

/** 用户关注的召唤与秘闻成就编号集合。 */
export const HONOR_ACHIEVEMENT_IDS: ReadonlySet<number> = new Set(HONOR_ACHIEVEMENT_ORDER);

/** 成就固定阶梯序号映射，未收录编号排在末尾并按编号升序兜底。 */
const ACHIEVEMENT_ORDER_INDEX = new Map<number, number>(
  HONOR_ACHIEVEMENT_ORDER.map((id, index) => [id, index]),
);

/** 计算单条成就的状态分组权重：待领奖(0) → 进行中/未知(1) → 已完成已领奖(2)。 */
function achievementStatusBucket(item: HonorAchievement): number {
  if (item.finished === true && item.claimed === false) return 0;
  if (item.finished !== true) return 1;
  return 2;
}

/**
 * 筛选用户关注的成就并按「待领奖 → 未完成 → 已完成」及固定阶梯序稳定排序。
 * @param list 账号快照中的原始成就列表；未读取时返回 undefined。
 * @returns 排序后的目标成就列表。
 */
export function buildSortedAchievements(
  list: readonly HonorAchievement[] | null | undefined,
): HonorAchievement[] | undefined {
  if (!list) return undefined;
  return list
    .filter((item) => HONOR_ACHIEVEMENT_IDS.has(item.id))
    .sort((left, right) => {
      const bucketDiff = achievementStatusBucket(left) - achievementStatusBucket(right);
      if (bucketDiff !== 0) return bucketDiff;
      const orderDiff =
        (ACHIEVEMENT_ORDER_INDEX.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (ACHIEVEMENT_ORDER_INDEX.get(right.id) ?? Number.MAX_SAFE_INTEGER);
      return orderDiff !== 0 ? orderDiff : left.id - right.id;
    });
}

/** 游戏徽章配置的静态快照与静态编号集合。 */
const badgeCatalog = [...badge1, ...badge2, ...badge3];
const knownBadgeIds = new Set(badgeCatalog.map((item) => item.id));
/** 游戏配置中的排序参数，不将未知条目推断为其他徽章。 */
const badgeSort = new Map(badgeCatalog.map((item) => [item.id, item]));

/** 合并账号持有状态后的徽章视图条目。 */
export type SortedBadgeItem = BadgeRecord & {
  /** 已读取时为是否持有；null 表示持有状态未读取。 */
  readonly held: boolean | null;
};

/** 合并静态目录与账号已获得徽章并按游戏配置排序。 */
export function buildSortedBadges(
  accountBadges: readonly BadgeRecord[] | null | undefined,
): SortedBadgeItem[] {
  const heldBadges = new Map(accountBadges?.map((item) => [item.id, item]));
  const allBadges = [
    ...badgeCatalog,
    ...(accountBadges ?? []).filter((item) => !knownBadgeIds.has(item.id)),
  ].filter((item) => !item.name?.startsWith('应援·') || heldBadges.has(item.id));
  return allBadges
    .map((item) => ({
      ...item,
      ...heldBadges.get(item.id),
      held: accountBadges == null ? null : heldBadges.has(item.id),
    }))
    .sort((left, right) => {
      const a = badgeSort.get(left.id);
      const b = badgeSort.get(right.id);
      return (
        Number(right.held === true) - Number(left.held === true) ||
        (a?.sort1 ?? 999) - (b?.sort1 ?? 999) ||
        (a?.sort2 ?? 999) - (b?.sort2 ?? 999) ||
        (b?.level ?? 0) - (a?.level ?? 0)
      );
    });
}

/** 按完成状态与归一化关键词筛选成就列表。 */
export function filterHonorAchievements(
  list: readonly HonorAchievement[] | undefined,
  status: string,
  normalizedQuery: string,
): HonorAchievement[] | undefined {
  return list?.filter((item) => {
    const rewards = Array.isArray(item.rewards) ? item.rewards : [];
    const statusOk =
      status === 'all' ||
      (status === 'finished' ? item.finished === true : item.finished === false);
    return (
      statusOk &&
      (!normalizedQuery ||
        [item.name, item.description, ...rewards.map((reward) => reward.name)]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery))
    );
  });
}

/** 按持有状态与归一化关键词筛选徽章列表。 */
export function filterHonorBadges(
  list: readonly SortedBadgeItem[],
  status: string,
  normalizedQuery: string,
): SortedBadgeItem[] {
  return list.filter(
    (item) =>
      (status === 'all' ||
        (status === 'owned'
          ? item.held === true
          : status === 'missing'
            ? item.held === false
            : item.held === null)) &&
      (!normalizedQuery ||
        [item.name, item.description, item.category]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)),
  );
}

/** @file 成就与角色空间徽章的静态目录整合、排序及条件筛选纯函数。 */
import badge1 from '../../../shared/catalog/data/badges/badges-1.json';
import badge2 from '../../../shared/catalog/data/badges/badges-2.json';
import badge3 from '../../../shared/catalog/data/badges/badges-3.json';
import type { AccountSnapshot, BadgeRecord } from '../../../shared/types/account-types';

/** 成就条目类型（直接复用快照定义）。 */
type HonorAchievement = NonNullable<AccountSnapshot['achievements']>[number];

/** 用户关注的召唤与秘闻成就编号。 */
export const HONOR_ACHIEVEMENT_IDS = new Set([235, 236, 237, 238, 239, 31004]);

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
  return list?.filter(
    (item) =>
      (status === 'all' || (status === 'finished' ? item.finished : !item.finished)) &&
      (!normalizedQuery ||
        [item.name, item.description, ...item.rewards.map((reward) => reward.name)]
          .join(' ')
          .toLowerCase()
          .includes(normalizedQuery)),
  );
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

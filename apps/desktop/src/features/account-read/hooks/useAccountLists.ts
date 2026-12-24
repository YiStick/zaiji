/** @file 在游戏资产页内转换、筛选并分页，启动时不加载外观等资产参考资料。 */
import { useMemo } from 'react';
import { paginationRange } from '../../../shared/pagination';
import { matchesFragmentCategory } from '../../assets/fragment-categories';
import { matchesHunlingFilters } from '../../assets/hunling-filters';
import { buildAccountLists } from '../model/account-lists';
import { matchesSoulAttribute } from '../model/soul-attribute-filter';
import { format } from '../model/view-config';
import type { useAccountRead } from './useAccountRead';

/**
 * 从共享筛选条件计算当前资产行；页面卸载不清除应用层条件。
 * @param account 当前快照、筛选条件及其更新操作。
 * @returns 原有条件与转换结果，供资产面板使用。
 */
export function useAccountLists(account: ReturnType<typeof useAccountRead>) {
  /** data 是当前快照；其余字段是本次分类、筛选与分页的全部条件。 */
  const {
    data,
    tab,
    query,
    page,
    position,
    soulAttribute,
    soulLevel,
    soulSuit,
    resourceFilter,
    fragmentCategory,
    hunlingFilters,
    cardPageSize,
  } = account;
  /** lists 仅随快照变化转换；翻页和后台读取进度变化继续复用。 */
  const lists = useMemo(() => buildAccountLists(data), [data]);
  /** filtered 缓存当前分类筛选结果；row、k、v 分别是候选行及待检索字段。 */
  const filtered = useMemo(() => {
    /** keyword 统一大小写，保持原有空格匹配规则。 */
    const keyword = query.toLowerCase();
    return (
      lists[tab]?.filter(
        (row) =>
          (tab !== 'souls' || position === 'all' || row.position === position) &&
          (tab !== 'souls' || matchesSoulAttribute(row, soulAttribute)) &&
          (tab !== 'souls' ||
            soulLevel === 'all' ||
            (soulLevel === 'unknown'
              ? row.strongLevel == null
              : String(row.strongLevel) === soulLevel)) &&
          (tab !== 'souls' ||
            soulSuit === 'all' ||
            (soulSuit === 'unknown' ? row.suitId == null : String(row.suitId) === soulSuit)) &&
          (tab !== 'items' ||
            resourceFilter === 'all' ||
            (resourceFilter === 'held' && typeof row.amount === 'number' && row.amount > 0) ||
            (resourceFilter === 'zero' && row.amount === 0) ||
            (resourceFilter === 'unknown' && !row.name)) &&
          (tab !== 'fragments' || matchesFragmentCategory(row, fragmentCategory)) &&
          (tab !== 'heroes' || matchesFragmentCategory(row, fragmentCategory)) &&
          (tab !== 'hunlings' || matchesHunlingFilters(row, hunlingFilters)) &&
          (!query ||
            Object.entries(row).some(
              ([k, v]) =>
                k !== 'sourceSoul' &&
                String(format(k, v, row))
                  .toLowerCase()
                  .includes(keyword),
            )),
      ) ?? []
    );
  }, [
    lists,
    tab,
    position,
    soulAttribute,
    soulLevel,
    soulSuit,
    resourceFilter,
    fragmentCategory,
    hunlingFilters,
    query,
  ]);
  /** pageSize、pages、current 分别为当前分类的每页数量、总页数与有效页码；式神碎片固定每页 20 项。 */
  const pageSize =
    tab === 'fragments'
      ? 20
      : ['souls', 'hunlings', 'skin_fragments'].includes(tab)
        ? cardPageSize
        : 30;
  const { pages, current } = paginationRange(filtered.length, pageSize, page);
  /** failureKey 延续角色与碎片分类所对应的实际读取错误键。 */
  const failureKey = ['heroes', 'roles'].includes(tab)
    ? 'heroes'
    : ['fragments', 'skin_fragments'].includes(tab)
      ? 'items'
      : tab;
  return { ...account, lists, filtered, current, pages, pageSize, failureKey };
}

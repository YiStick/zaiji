/** @file 把已核对的游戏资源编号关联到名称，保留快照原始数量。 */
import type { AssetItem } from '../../../shared/types/asset-types';
import { resourceNamesById } from './resource-names';

/**
 * 根据资源编号补充常用资源名称；没有映射的条目保留游戏原名称。
 * @param items 账号快照的原始资源条目。
 * @returns 新的资源列表，未读取时保留空值。
 */
export function nameResources(
  items: AssetItem[] | null | undefined,
): AssetItem[] | null | undefined {
  return (
    items?.map((item) => {
      /** name 为已核对的名称；限时属性与展示分类独立，供后续工作台复用。 */
      const name = resourceNamesById[String(item.id)] ?? item.name;
      return {
        ...item,
        name,
        ...(item.isLimited === true || name?.includes('限时') ? { isLimited: true } : {}),
      };
    }) ?? items
  );
}

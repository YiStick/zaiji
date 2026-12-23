/** @file 从已读取资源中识别限时道具并提取游戏配置中的截止文字。 */
import { fragmentCatalog, realmCardCatalog } from '../../../shared/catalog/assets';
import type { AssetItem } from '../../../shared/types/asset-types';
import { appearanceCatalog } from '../../appearance/catalog';
import { resourceGroups } from './resource-groups';
import { resourceNamesById } from './resource-names';
import { isSkinFragment } from './skin-fragments';

/** 已有分类中的编号和名称，限时资源不重复归类。 */
const categorizedIds = new Set([
  ...Object.keys(resourceNamesById),
  ...fragmentCatalog.flatMap((item) => [String(item.shardId), String(item.bookId)]),
  ...realmCardCatalog.map((item) => String(item.id)),
  ...appearanceCatalog.map((item) => String(item.id)),
]);
/** 盘点使用的名称也需排除，避免已知名称以其他编号重复出现。 */
const categorizedNames = new Set(resourceGroups.flatMap((group) => group.names));

/**
 * 判断资源是否带有限时属性；兼容没有该属性的旧快照。
 * @param item 账号资源条目。
 * @returns 是否识别为限时资源。
 */
export function isTimeLimited(item: AssetItem): boolean {
  return item.isLimited === true || (typeof item.name === 'string' && item.name.includes('限时'));
}
/**
 * 判断其他资源是否为当前持有的限时资源；零数量不列为持有。
 * @param item 游戏快照中的资源。
 * @returns 是否应列入限时资源。
 */
export function isHeldTimedResource(item: AssetItem): boolean {
  return (
    !categorizedIds.has(String(item.id)) &&
    !isSkinFragment(item) &&
    typeof item.name === 'string' &&
    !categorizedNames.has(item.name) &&
    isTimeLimited(item) &&
    item.amount > 0
  );
}

/**
 * 提取游戏原文中的截止时间；格式不匹配时保留未知，避免推断。
 * @param description 游戏配置说明。
 * @returns 截止时间原文或空值。
 */
export function timedDeadline(description: unknown): string | null {
  if (typeof description !== 'string') return null;
  /** match 捕获游戏说明中明确标示的有效期。 */
  const match = description.match(/使用有效期截至\s*(\d{4}年\d{1,2}月\d{1,2}日\s*\d{1,2}:\d{2})/);
  return match?.[1] ?? null;
}

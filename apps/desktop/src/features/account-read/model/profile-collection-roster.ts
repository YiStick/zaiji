/** @file 生成离线图鉴范围，校验同步与缓存的公开式神类型编号。 */
import collaborations from '../../../shared/catalog/data/collaborations.json';
import profileCollectionAdditions from '../../../shared/catalog/data/profile-collection-additions.json';
import { shikigamiCatalog } from '../../../shared/catalog/shikigami-catalog';
import type { CharacterCatalogEntry } from '../../../shared/types/character-types';

/** 游戏图鉴收录的全部稀有度，包含单独分类的呱式神。 */
const COLLECTION_RARITIES = new Set(['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱']);

/**
 * 从客户端资料生成非联动式神范围。
 * @param catalog 按类型编号索引的式神资料。
 * @param collaborationIds 已核实的联动式神类型编号映射。
 * @returns 按式神类型去重的离线图鉴范围。
 */
export function catalogCollectionIds(
  catalog: Record<string, CharacterCatalogEntry>,
  collaborationIds: Record<string, string>,
): ReadonlySet<string> {
  return new Set(
    Object.entries(catalog)
      .filter(
        ([id, entry]) =>
          COLLECTION_RARITIES.has(entry.rarity ?? '') && !Object.hasOwn(collaborationIds, id),
      )
      .map(([id]) => id),
  );
}

/** 内置范围合并档案专用补充资料，按编号优先使用已有的详细式神资料。 */
export const bundledProfileCollectionIds = catalogCollectionIds(
  { ...profileCollectionAdditions, ...shikigamiCatalog },
  collaborations,
);

/**
 * 校验历史快照或同步结果中的式神类型编号。
 * @param id 待校验的编号，可为整数或十进制字符串。
 * @returns 是否为可无损表示的正整数编号。
 */
export function isProfileCollectionId(id: unknown): id is string | number {
  return (
    (typeof id === 'number' || typeof id === 'string') &&
    /^[1-9]\d*$/.test(String(id)) &&
    Number.isSafeInteger(Number(id))
  );
}

/**
 * 将外部名单转换为可统计的范围，拒绝异常或缺少已核实式神的名单。
 * @param value 原生命令或本地缓存提供的类型编号数组。
 * @returns 校验后的非联动式神范围，资料不完整时为空。
 */
export function parseProfileCollectionIds(value: unknown): ReadonlySet<string> | null {
  if (!Array.isArray(value) || !value.every(isProfileCollectionId)) return null;

  /** ids 使用与历史收录匹配的十进制字符串，剔除资料已核实的联动编号。 */
  const ids = new Set(value.map(String));
  if (ids.size !== value.length) return null;
  for (const id of Object.keys(collaborations)) ids.delete(id);
  for (const id of bundledProfileCollectionIds) {
    if (!ids.has(id)) return null;
  }
  return ids;
}

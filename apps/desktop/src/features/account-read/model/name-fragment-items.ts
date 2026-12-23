/** @file 使用已核对的式神碎片资料补充资源明细名称。 */
import type {
  AssetItem,
  FragmentDefinition,
  FragmentHero,
} from '../../../shared/types/asset-types';

/**
 * 为缺少游戏名称的快照补充已知碎片和契约书名称；编号冲突时不猜测。
 * @param items 快照中的资源条目。
 * @param definitions 已核对的碎片及契约书编号。
 * @param heroes 式神名称资料。
 * @returns 保留原数量及编号、补充可确认名称的条目。
 */
export function nameFragmentItems(
  items: AssetItem[] | null | undefined,
  definitions: FragmentDefinition[],
  heroes: Record<string, FragmentHero>,
) {
  if (!items) return items;
  /** names 记录资料名称，冲突编号标为空以避免错误映射。 */
  const names = new Map<string, string | null>();
  for (const definition of definitions) {
    /** heroName 是已核对的式神名称。 */
    const heroName = heroes[String(definition.heroId)]?.name;
    if (!heroName) continue;
    for (const [id, name] of [
      [definition.shardId, `${heroName}（碎片）`],
      [definition.bookId, `契约书·${heroName}`],
    ] as const) {
      /** key 为统一格式的资源编号，existing 为此前匹配结果。 */
      const key = String(id);
      const existing = names.get(key);
      names.set(key, existing === undefined || existing === name ? name : null);
    }
  }
  return items.map((item) =>
    item.name ? item : { ...item, name: names.get(String(item.id)) ?? null },
  );
}

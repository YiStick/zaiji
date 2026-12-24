/**
 * @file 根据已核对的资料映射整理当前账号的式神碎片与结界卡。
 */
import type {
  AssetItem,
  FragmentDefinition,
  FragmentHero,
  RealmCard,
  RealmCardDefinition,
  RealmCardSummary,
} from '../../shared/types/asset-types';

/** 为一种已核实或未知结界卡建立零数量汇总。
 * @param id 类型分组键。
 * @param name 实际配置名称或保留编号的未知名称。
 * @returns 所有星级、未知星级与合计均为零的汇总行。
 */
function emptyRealmCard(id: string, name: string): RealmCardSummary {
  return {
    id,
    name,
    star1: 0,
    star2: 0,
    star3: 0,
    star4: 0,
    star5: 0,
    star6: 0,
    unknownStar: 0,
    total: 0,
  };
}

/** 式神碎片展示时的品级排序优先级（未识别稀有度排在末尾）。 */
const FRAGMENT_RARITY_ORDER: ReadonlyMap<string, number> = new Map(
  ['UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱', '素材'].map((rarity, index) => [rarity, index]),
);

/**
 * 按碎片资源编号关联式神资料和账号数量，按品级升序、同品级数量降序排列。
 * @param items 账号资源列表。
 * @param definitions 式神碎片映射。
 * @param heroes 式神资料。
 * @param collaborations 联动式神编号映射。
 * @returns 有实际数量记录的碎片；未读取资源时返回空值。
 */
export function buildFragments(
  items: AssetItem[] | null | undefined,
  definitions: FragmentDefinition[],
  heroes: Record<string, FragmentHero>,
  collaborations: Record<string, string> = {},
) {
  if (!Array.isArray(items)) return null;
  /**
   * amounts 将资源编号关联到实际读取数量。
   */
  const amounts = new Map(items.map((item) => [String(item.id), item.amount]));
  return definitions
    .flatMap((definition) => {
      /**
       * amount 是当前碎片数量；非数值或零数量不列入持有资产。
       */
      const amount = amounts.get(String(definition.shardId));
      if (typeof amount !== 'number' || amount <= 0) return [];
      return [
        {
          id: definition.shardId,
          name: heroes[String(definition.heroId)]?.name ?? `未知式神（${definition.heroId}）`,
          rarity: heroes[String(definition.heroId)]?.rarity ?? null,
          avatar: heroes[String(definition.heroId)]?.avatar ?? null,
          isCollaboration: Object.hasOwn(collaborations, String(definition.heroId)),
          amount,
          required: definition.required,
          books: amounts.get(String(definition.bookId)) ?? null,
        },
      ];
    })
    .sort(
      (left, right) =>
        (FRAGMENT_RARITY_ORDER.get(left.rarity ?? '') ?? FRAGMENT_RARITY_ORDER.size) -
          (FRAGMENT_RARITY_ORDER.get(right.rarity ?? '') ?? FRAGMENT_RARITY_ORDER.size) ||
        right.amount - left.amount ||
        left.id - right.id,
    );
}

/**
 * 按名称和星级汇总结界卡实例。
 * @param cards 账号结界卡实例。
 * @param definitions 卡片类型资料。
 * @returns 汇总列表；未读取卡片时返回空值。
 */
export function buildRealmCards(
  cards: RealmCard[] | null | undefined,
  definitions: RealmCardDefinition[],
): RealmCardSummary[] | null {
  if (!Array.isArray(cards)) return null;
  /**
   * names 索引资料；groups 汇总各类型；seen 避免重复实例。
   */
  const names = new Map(definitions.map((item) => [String(item.id), item]));
  const groups = new Map<string, RealmCardSummary>();
  const seen = new Set<string>();
  /** definition 用于补齐全部已核实类型；仅在账号卡片已读取时，未持有类型才显示零。 */
  for (const definition of definitions) {
    if (!definition.name || definition.defaultVisible === false) continue;
    /** key 仍按名称合并不同编号及星级，不重复创建同一种卡。 */
    const key = `known:${definition.name}`;
    if (!groups.has(key)) groups.set(key, emptyRealmCard(key, definition.name));
  }
  /**
   * card 是当前实例；编号缺失或重复时不计入汇总。
   */
  for (const card of cards) {
    if (card.uid == null || seen.has(String(card.uid))) continue;
    seen.add(String(card.uid));
    /**
     * id 是卡片类型编号；info 是名称及星级映射。
     */
    const id = String(card.itemId);
    const info = names.get(id);
    const name = info?.name ?? `未知结界卡（${id}）`;
    const key = info?.name ? `known:${info.name}` : `unknown:${id}`;
    if (!groups.has(key)) {
      groups.set(key, emptyRealmCard(key, name));
    }
    /**
     * row 是当前类型的汇总行；未知星级独立计数，不能默认为零。
     */
    const row = groups.get(key);
    if (!row) continue;
    /** star 是资料中的星级，超出一至六星时单独统计。 */
    const star = Number(info?.star);
    if (Number.isInteger(star) && star >= 1 && star <= 6)
      row[
        `star${star}` as keyof Pick<
          RealmCardSummary,
          'star1' | 'star2' | 'star3' | 'star4' | 'star5' | 'star6'
        >
      ] += 1;
    else row.unknownStar += 1;
    row.total += 1;
  }
  /**
   * priority 为常用卡片的展示顺序，其余类型按名称排序。
   */
  const priority = new Map([
    ['太阴符咒', 0],
    ['伞室内', 1],
    ['斗鱼', 2],
    ['太鼓', 3],
  ]);
  return [...groups.values()].sort(
    (left, right) =>
      (priority.get(left.name) ?? 99) - (priority.get(right.name) ?? 99) ||
      left.name.localeCompare(right.name, 'zh-CN'),
  );
}

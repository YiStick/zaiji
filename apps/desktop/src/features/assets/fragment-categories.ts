/** @file 式神碎片分类配置；联动与稀有度分类可以交叉。 */

/** 可筛选的碎片或式神信息；数量缺失时不计入总片数。 */
export interface FragmentCategoryRow {
  /** 式神的稀有度。 */
  rarity?: string | null;
  /** 是否为联动式神。 */
  isCollaboration?: boolean;
  /** 读取到的碎片数量。 */
  amount?: number | null;
  /** 账号中当前持有的式神实例数。 */
  count?: number | null;
  /** 是否属于本地图鉴资料。 */
  isCatalogEntry?: boolean;
}

/** fragmentCategories 为界面中支持的全部筛选类别。 */
export const fragmentCategories = ['全部', 'UR', 'SP', 'SSR', 'SR', 'R', 'N', '呱', '素材', '联动'];

/**
 * 判断碎片是否符合分类。
 * @param row 当前碎片或式神记录。
 * @param category 用户选择的分类。
 * @returns 记录是否属于该分类。
 */
export function matchesFragmentCategory(row: FragmentCategoryRow, category: string): boolean {
  if (category === '全部') return true;
  if (category === '联动') return row.isCollaboration === true;
  return row.rarity === category;
}

/**
 * 统计分类中实际读取到的碎片总片数。
 * @param rows 账号碎片记录。
 * @param category 用户选择的分类。
 * @returns 符合分类的碎片数量之和。
 */
export function countFragmentPieces(rows: FragmentCategoryRow[], category: string): number {
  return rows.reduce(
    (total, row) =>
      matchesFragmentCategory(row, category) &&
      typeof row.amount === 'number' &&
      Number.isFinite(row.amount)
        ? total + row.amount
        : total,
    0,
  );
}

/**
 * 统计指定分类的图鉴种类及当前持有实例。
 * @param rows 图鉴与实际持有式神的合并结果。
 * @param category 所选分类，联动可与稀有度交叉。
 * @param available 式神实例分类是否完整读取。
 * @returns 无法确认的账号统计以空值表示。
 */
export function countHeroCategory(
  rows: FragmentCategoryRow[],
  category: string,
  available = true,
): {
  /** 本地图鉴中的种类数。 */
  catalog: number;
  /** 当前持有的式神实例数，数据不完整时为未知。 */
  owned: number | null;
} {
  /** selected 包括账号中的未知类型；catalogRows 只统计图鉴中存在的类型。 */
  const selected = rows.filter((row) => matchesFragmentCategory(row, category));
  const catalogRows = selected.filter((row) => row.isCatalogEntry === true);
  /** 已持有要求分类完整且每条数量有效，不能把缺失数据当作零。 */
  const owned =
    available &&
    selected.every(
      (row) => typeof row.count === 'number' && Number.isSafeInteger(row.count) && row.count >= 0,
    )
      ? selected.reduce((total, row) => total + (row.count ?? 0), 0)
      : null;
  return { catalog: catalogRows.length, owned };
}

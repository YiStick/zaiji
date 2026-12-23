/** @file 按各数据分类的展示单位统计账号数据数量。 */

/** 不同数据分类需要累加的数量字段。 */
const quantityFields: Record<string, string> = {
  heroes: 'count',
  fragments: 'amount',
  skin_fragments: 'amount',
  realm_cards: 'total',
  items: 'amount',
};

/**
 * 计算已读取分类的总数。
 * @param key 数据分类名称。
 * @param rows 读取到的数据行；未读取时为空。
 * @returns 数量总和或未读取状态。
 */
export function getDatasetTotal(
  key: string,
  rows: Record<string, unknown>[] | null | undefined,
): number | null {
  if (!Array.isArray(rows)) return null;
  /** quantityField 是需要汇总的数量字段；其他分类按记录数统计。 */
  const quantityField = quantityFields[key];
  if (!quantityField) return rows.length;
  return rows.reduce((total, row) => {
    /** value 是当前记录的数量，非有限数值不参与汇总。 */
    const value = row[quantityField];
    return total + (typeof value === 'number' && Number.isFinite(value) ? value : 0);
  }, 0);
}

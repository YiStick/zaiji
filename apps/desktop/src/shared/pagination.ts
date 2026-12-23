/** @file 计算列表的有效分页范围，供不同功能复用。 */

/**
 * 计算总页数及有效页码。
 * @param total 筛选后的记录数量。
 * @param pageSize 每页数量，必须大于零。
 * @param page 从零开始的页码。
 * @returns 总页数及有效页码，空列表保留一页。
 */
export function paginationRange(total: number, pageSize: number, page: number) {
  /** 空列表保留一页，记录减少时页码不超过末页。 */
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, pages - 1);
  return { pages, current };
}

/** @file 保留有限数量的最高分配装，同分时保留稳定的搜索顺序。 */
import type { SearchResult } from './search-types';

/** 界面最多展示二十套，避免搜索结果无限占用内存。 */
export const maximumSearchResults = 20;

/** 规范搜索的保留数量。@param value 请求数量。@returns 一至二十，未指定时保留原单套语义。 */
export function searchResultLimit(value: number | undefined): number {
  return value !== undefined && Number.isFinite(value)
    ? Math.max(1, Math.min(maximumSearchResults, Math.trunc(value)))
    : 1;
}

/** 建立排名容器。@param limit 已规范的最大保留数量。@returns 插入、阈值及排序结果。 */
export function createSearchRanking(limit: number) {
  /** results 始终按原始目标值降序，不使用显示舍入后的数字排序。 */
  const results: SearchResult[] = [];
  return {
    results,
    /** 前 K 套未收满前不能按最高分剪掉后续次优方案。 */
    get threshold(): number | null {
      return results.length < limit ? null : results[results.length - 1].value;
    },
    /** 插入新方案并截断尾部。@param result 完整的六件组合。@returns 无返回值。 */
    add(result: SearchResult): void {
      if (!Number.isFinite(result.value)) return;
      if (results.length === limit && result.value <= results[results.length - 1].value) return;
      if (
        results.some((entry) =>
          entry.pieces.every((piece, index) => piece === result.pieces[index]),
        )
      )
        return;
      const index = results.findIndex((entry) => entry.value < result.value);
      if (index < 0) results.push(result);
      else results.splice(index, 0, result);
      if (results.length > limit) results.pop();
    },
  };
}

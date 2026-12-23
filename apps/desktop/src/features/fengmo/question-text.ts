/** @file 提供题目与答案的标准化比较，不改变显示原文。 */

/** 去掉空格与标点，支持全角输入和部分关键词匹配。
 * @param value 待比较的题目、答案或关键词。
 * @returns 用于搜索和去重的标准文字。
 */
export function normalizeQuestion(value: string) {
  return value
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[\p{P}\p{S}\s]/gu, '');
}

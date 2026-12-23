/** @file 按题干或客户端选项组的答案检索，返回每道题的最佳匹配。 */
import type { ClientQuestion, QuestionEntry } from './question-bank';
import { normalizeQuestion } from './question-text';

/** 用户选择的检索字段。 */
export type SearchField = 'question' | 'answer';
/** 题目结果与可解释的匹配类型。 */
export interface QuestionMatch {
  /** 匹配的题目及其所有选项组。 */
  entry: QuestionEntry;
  /** 用于排序的匹配分值。 */
  score: number;
  /** 用于页面说明的匹配依据。 */
  kind: '全部题目' | '完整匹配' | '包含关键词' | '近似匹配';
  /** 答案检索找到的选项组，用于展示匹配答案。 */
  answerVariant?: ClientQuestion;
}

/** 生成连续双字片段，辅助处理漏字与相近题目。
 * @param value 标准化后的文字。
 * @returns 无重复的连续双字片段。
 */
function pairs(value: string) {
  return new Set(
    Array.from({ length: Math.max(0, value.length - 1) }, (_, index) =>
      value.slice(index, index + 2),
    ),
  );
}

/** 比较单条题干或答案里的关键词。
 * @param text 标准化后的题干或单组选项的答案。
 * @param needle 标准化后的完整查询文字。
 * @param tokens 由空格分开的标准化关键词。
 * @returns 完整或包含匹配的分值及说明，未匹配时为 null。
 */
function matchKeywords(
  text: string,
  needle: string,
  tokens: readonly string[],
): Pick<QuestionMatch, 'score' | 'kind'> | null {
  if (text === needle) return { score: 3, kind: '完整匹配' };
  if (text.includes(needle) || tokens.every((token) => text.includes(token))) {
    return {
      score: 2 + needle.length / Math.max(needle.length, text.length),
      kind: '包含关键词',
    };
  }
  return null;
}

/** 按完整、包含、近似的顺序检索；短词只接受包含匹配。
 * @param entries 当前有效题库。
 * @param query 允许空格分隔多个关键词。
 * @param field 按问题或答案查找。
 * @returns 已排序的结果；空关键词返回全部题目。
 */
export function searchQuestions(
  entries: readonly QuestionEntry[],
  query: string,
  field: SearchField,
): QuestionMatch[] {
  /** needle 和 tokens 分别用于整体匹配与多关键词匹配。 */
  const needle = normalizeQuestion(query);
  const tokens = query.trim().split(/\s+/).map(normalizeQuestion).filter(Boolean);
  if (!needle) return entries.map((entry) => ({ entry, score: 0, kind: '全部题目' }));
  /** 查询的双字片段用于题干近似匹配。 */
  const queryPairs = pairs(needle);
  return entries
    .flatMap((entry): QuestionMatch[] => {
      if (field === 'answer') {
        /** 同一道题只返回分值最高的选项组，关键词应匹配同组答案。 */
        let best: QuestionMatch | undefined;
        for (const variant of entry.variants) {
          /** 仅用当前组选项的正确答案打分。 */
          const match = matchKeywords(normalizeQuestion(variant.answer), needle, tokens);
          if (match && (!best || match.score > best.score)) {
            best = { entry, ...match, answerVariant: variant };
          }
        }
        return best ? [best] : [];
      }

      /** 题目模式先比较标准化题干，再以双字片段查找近似题目。 */
      const text = normalizeQuestion(entry.question);
      const match = matchKeywords(text, needle, tokens);
      if (match) return [{ entry, ...match }];
      if (needle.length < 3) return [];
      /** candidatePairs 为题干片段，overlap 和 coverage 衡量与查询的重合程度。 */
      const candidatePairs = pairs(text);
      const overlap = [...queryPairs].filter((pair) => candidatePairs.has(pair)).length;
      const coverage = overlap / queryPairs.size;
      if (overlap < 2 || coverage < 0.6) return [];
      return [
        { entry, score: (2 * overlap) / (queryPairs.size + candidatePairs.size), kind: '近似匹配' },
      ];
    })
    .sort(
      (left, right) =>
        right.score - left.score ||
        left.entry.id.localeCompare(right.entry.id, 'zh-CN', { numeric: true }),
    );
}

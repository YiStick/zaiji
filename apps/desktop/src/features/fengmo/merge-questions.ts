/** @file 按题干合并客户端题目，保留各组选项与答案的对应关系。 */
import type { ClientQuestion, QuestionEntry } from './question-bank';
import { normalizeQuestion } from './question-text';

/** 将重复题干收为一条检索项，并去掉选项和答案完全相同的记录。
 * @param questions 按原始分片顺序载入的客户端题目。
 * @returns 每个标准化题干的首条原文及其选项组。
 */
export function mergeQuestions(questions: readonly ClientQuestion[]): QuestionEntry[] {
  /** 题干和选项组都按首次出现的顺序保留。 */
  const variantsByQuestion = new Map<string, Map<string, ClientQuestion>>();
  for (const record of questions) {
    /** 比较时忽略题干的排版差异，展示时使用客户端原文。 */
    const stem = normalizeQuestion(record.question);
    /** 选项的展示顺序可以变化，同组选项的正确答案文字必须一致。 */
    const optionKey = JSON.stringify([[...record.options].sort(), record.answer]);
    /** 同题干已收录的选项组，首次遇到该题干时建立。 */
    const variants = variantsByQuestion.get(stem) ?? new Map<string, ClientQuestion>();
    if (!variants.has(optionKey)) variants.set(optionKey, record);
    variantsByQuestion.set(stem, variants);
  }

  return Array.from(variantsByQuestion.values(), (group) => {
    /** group 中收录的选项组，首条记录为列表提供题干和编号。 */
    const variants = [...group.values()];
    const [first] = variants;
    return { id: first.id, question: first.question, variants };
  });
}

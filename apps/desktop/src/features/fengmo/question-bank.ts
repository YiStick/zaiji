/** @file 从游戏客户端静态题表建立按题干去重的离线题库。 */
import { mergeQuestions } from './merge-questions';

/** 静态题表中的一条原始题目及其选项。 */
export interface ClientQuestion {
  /** 客户端题表给出的稳定记录编号。 */
  readonly id: string;
  /** 客户端题干原文。 */
  readonly question: string;
  /** 题表指定的正确选项文字。 */
  readonly answer: string;
  /** 客户端题表中的四个原始选项，保留题表顺序。 */
  readonly options: readonly string[];
  /** 正确选项在 options 中的零基位置。 */
  readonly correctIndex: number;
}

/** 每个标准化题干对应一个可检索条目。 */
export interface QuestionEntry {
  /** 首条客户端记录的编号，用于列表选择及排序。 */
  readonly id: string;
  /** 首条客户端记录的题干原文，用于列表与详情。 */
  readonly question: string;
  /** 至少一组选项，每组保留对应的客户端答案。 */
  readonly variants: readonly ClientQuestion[];
}

/** 客户端题表随查询页面分包载入，保留原始选项。 */
const gameChunks = import.meta.glob<ClientQuestion[]>('./data/game-*.json', {
  eager: true,
  import: 'default',
});

/** 按分片顺序载入题表原始记录，供建库和逐条核对。 */
export const clientQuestions = Object.keys(gameChunks)
  .sort()
  .flatMap((key) => gameChunks[key]);

/** 列表与搜索共用的客户端题库。 */
export const builtinQuestions = mergeQuestions(clientQuestions);

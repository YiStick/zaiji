/** @file 逐条核对客户端题表的覆盖、选项和答案，并验证题表转换。 */
import { expect, it } from 'vitest';
import completeSource from '../src/features/fengmo/data/complete-source.json';
import { mergeQuestions } from '../src/features/fengmo/merge-questions';
import { builtinQuestions, clientQuestions } from '../src/features/fengmo/question-bank';
import { normalizeQuestion } from '../src/features/fengmo/question-text';
import { searchQuestions } from '../src/features/fengmo/search-questions';
import { convertGameQuestions, parseQuestionCsv } from '../tools/sync-question-sources';

it('客户端 758 条记录的题干、选项顺序及正确索引均可逐条核对', () => {
  expect(clientQuestions).toHaveLength(completeSource.game.count);
  /** 分组后的各组选项与题表原始编号一一对应。 */
  const variants = builtinQuestions.flatMap((entry) => entry.variants);
  const byId = new Map(variants.map((variant) => [variant.id, variant] as const));
  expect(variants).toHaveLength(clientQuestions.length);
  expect(byId.size).toBe(clientQuestions.length);
  for (const raw of clientQuestions) {
    expect(byId.get(raw.id), raw.id).toEqual(raw);
    expect(raw.options).toHaveLength(4);
    expect(raw.options[raw.correctIndex]).toBe(raw.answer);
  }
  for (const entry of builtinQuestions) {
    expect(entry.question).toBe(entry.variants[0]?.question);
    for (const variant of entry.variants) {
      expect(normalizeQuestion(variant.question)).toBe(normalizeQuestion(entry.question));
    }
  }
});

it('同一题干只有一条结果，按各组选项的客户端答案均能找到', () => {
  /** 客户端同题干的六组选项应归入同一个检索项。 */
  const question = '以下式神中，有兄弟或姐妹是谁？';
  const siblings = searchQuestions(builtinQuestions, question, 'question').filter(
    (match) => match.entry.question === question,
  );
  expect(siblings).toHaveLength(1);
  expect(siblings[0].entry.variants.map((variant) => variant.answer)).toEqual([
    '鬼使黑',
    '童男',
    '童女',
    '跳跳哥哥',
    '跳跳妹妹',
    '跳跳弟弟',
  ]);
  for (const variant of siblings[0].entry.variants) {
    /** 同一题即使有多组答案，也只返回一项并带上命中的选项组。 */
    const matches = searchQuestions(builtinQuestions, variant.answer, 'answer').filter(
      (match) => match.entry.question === question,
    );
    expect(matches).toHaveLength(1);
    expect(matches[0].answerVariant).toBe(variant);
  }
  expect(searchQuestions(builtinQuestions, '鬼使黑 童男', 'answer')).toHaveLength(0);
  /** 礼盒题显示客户端的正确选项。 */
  const gift = builtinQuestions.find((entry) => entry.question.includes('朴素的御魂礼盒'));
  expect(gift?.variants.map((variant) => variant.answer)).toEqual(['40']);
});

it('去除仅有排版和选项顺序差异的重复记录', () => {
  /** 重复记录改变问号宽度和选项排列，正确答案仍是原来的文字。 */
  const original = clientQuestions[0];
  const repeated = {
    ...original,
    id: 'game-repeated',
    question: original.question.replace('？', '?'),
    options: [...original.options].reverse(),
    correctIndex: original.options.length - 1 - original.correctIndex,
  };
  expect(mergeQuestions([original, repeated])).toEqual([
    { id: original.id, question: original.question, variants: [original] },
  ]);
});

it('导入源文件时检查引号、题表索引及选项完整性，不推测缺失答案', () => {
  expect(parseQuestionCsv('question,answer\r\n"含,逗号","双""引号"\r\n')).toEqual([
    ['question', 'answer'],
    ['含,逗号', '双"引号'],
  ]);
  expect(() => parseQuestionCsv('"缺少引号')).toThrow();
  expect(() => convertGameQuestions([{ id: 1, question: '题目', correct: 0 }])).toThrow('选项编号');
  expect(() =>
    convertGameQuestions([{ id: 1, question: '题目', correct: 2, answer1: '一', answer2: '二' }]),
  ).toThrow('选项缺失');
  expect(
    convertGameQuestions([
      {
        id: 1,
        question: '题目',
        correct: 2,
        answer1: '一',
        answer2: '二',
        answer3: '三',
        answer4: '四',
      },
    ])[0].answer,
  ).toBe('二');
});

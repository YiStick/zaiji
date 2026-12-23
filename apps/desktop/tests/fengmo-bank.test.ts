/** @file 验证客户端离线题库的检索范围、去重与关键词匹配。 */
import { describe, expect, it } from 'vitest';
import { builtinQuestions } from '../src/features/fengmo/question-bank';
import { normalizeQuestion } from '../src/features/fengmo/question-text';
import { searchQuestions } from '../src/features/fengmo/search-questions';

describe('逢魔离线题库', () => {
  it('仅收录客户端题干，同一题干只收录一次', () => {
    expect(builtinQuestions).toHaveLength(725);
    expect(new Set(builtinQuestions.map((entry) => entry.id)).size).toBe(725);
    expect(new Set(builtinQuestions.map((entry) => normalizeQuestion(entry.question))).size).toBe(
      725,
    );
    expect(searchQuestions(builtinQuestions, '博士作为官名最早出现在', 'question')).toHaveLength(0);
    expect(
      searchQuestions(builtinQuestions, '铁鼠的口头禅是什么', 'question')[0]?.entry.question,
    ).toBe('铁鼠的口头禅是什么？');
  });

  it('忽略标点和全角字符，并支持分开的多个关键词', () => {
    expect(normalizeQuestion(' ＡＢＣ，阿修罗？ ')).toBe('abc阿修罗');
    /** 客户端原题提供连续和分隔关键词的基准。 */
    const results = searchQuestions(builtinQuestions, '阿修罗 理性', 'question');
    expect(results[0]?.entry.variants[0]?.answer).toBe('9');
    expect(results[0]?.kind).toBe('包含关键词');
    expect(
      searchQuestions(builtinQuestions, '阿修罗「理性」印记的获得上限是?', 'question')[0]?.kind,
    ).toBe('完整匹配');
    expect(
      searchQuestions(builtinQuestions, '阿修罗攻击', 'question')[0]?.entry.variants[0]?.answer,
    ).toBe('诛灭');
  });

  it('按答案查找时不混入题目字段，未知关键词返回空结果', () => {
    expect(searchQuestions(builtinQuestions, '炼狱之门', 'answer')[0]?.entry.question).toContain(
      '阿修罗',
    );
    expect(searchQuestions(builtinQuestions, '炼狱之门', 'question')).toHaveLength(0);
    expect(searchQuestions(builtinQuestions, '撒谎', 'answer')).toHaveLength(0);
    expect(searchQuestions(builtinQuestions, '完全未收录的火星问题XYZ', 'question')).toHaveLength(
      0,
    );
  });
});

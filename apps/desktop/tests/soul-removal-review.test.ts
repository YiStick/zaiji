/** @file 检查满级御魂批次清理的替代证据、状态保护和联合数量约束。 */
import { expect, it } from 'vitest';
import { reviewRemovalBatch } from '../src/features/soul-calculator/evaluation';
import type { RemovalPieceState } from '../src/features/soul-calculator/evaluation';
import {
  evaluationPieces,
  evaluationPool,
  evaluationSoul,
  replaceEvaluationSoul,
} from './soul-evaluation-fixtures';

/** 只有明确确认的状态才能进入限定用途人工复核。 */
const confirmed: RemovalPieceState = {
  locked: false,
  equipped: false,
  coverageComplete: true,
  protectedReasons: [],
};

it('各自可替代的两颗不能同时清掉，证据必须排除整个批次', () => {
  const a = evaluationPieces('原');
  const alternative = evaluationSoul('替代', 1);
  const b = replaceEvaluationSoul(a, alternative);
  const inventory = [...a, alternative];
  const pools = [evaluationPool('输出', [a, b])];
  const states = new Map([
    ['原-1', confirmed],
    ['替代', confirmed],
  ]);
  expect(reviewRemovalBatch(inventory, ['原-1'], states, pools).status).toBe('reviewable-in-scope');
  expect(reviewRemovalBatch(inventory, ['替代'], states, pools).status).toBe('reviewable-in-scope');
  expect(reviewRemovalBatch(inventory, ['原-1', '替代'], states, pools).status).toBe('no-witness');
});

it.each([
  ['锁定', { ...confirmed, locked: true }, 'protected'],
  ['在用', { ...confirmed, equipped: true }, 'protected'],
  ['极限保护', { ...confirmed, protectedReasons: ['本类最快命中尾'] }, 'protected'],
  ['锁定未知', { ...confirmed, locked: null }, 'needs-data'],
  ['装备未知', { ...confirmed, equipped: null }, 'needs-data'],
  ['覆盖不足', { ...confirmed, coverageComplete: false }, 'needs-data'],
] as const)('%s 不能因有替代品就清理', (_, state, expected) => {
  const a = evaluationPieces('原');
  const spare = evaluationSoul('备', 1);
  expect(
    reviewRemovalBatch([...a, spare], ['原-1'], new Map([['原-1', state]]), [
      evaluationPool('输出', [a, replaceEvaluationSoul(a, spare)]),
    ]).status,
  ).toBe(expected);
});

it('没有明确任务或保底线时，不用低手数代替保留证明', () => {
  const a = evaluationPieces('原');
  const states = new Map([['原-1', confirmed]]);
  expect(reviewRemovalBatch(a, ['原-1'], states, []).status).toBe('needs-data');
  const pool = evaluationPool('输出', [a]);
  delete pool.floor;
  expect(reviewRemovalBatch(a, ['原-1'], states, [pool]).status).toBe('needs-data');
});

it('保底线阻止通过降低配置证明可清理，未满级品不进入此报告', () => {
  const a = evaluationPieces('原', { attackAdditionVal: 100 });
  const spare = evaluationSoul('较弱', 1, { attackAdditionVal: 50 });
  const states = new Map([['原-1', confirmed]]);
  const pools = [evaluationPool('输出', [a, replaceEvaluationSoul(a, spare)], 1100)];
  expect(reviewRemovalBatch([...a, spare], ['原-1'], states, pools).status).toBe('no-witness');
  const lower = evaluationPieces('未满');
  lower[0].strongLevel = 14;
  expect(reviewRemovalBatch(lower, ['未满-1'], new Map([['未满-1', confirmed]]), []).status).toBe(
    'protected',
  );
});

it('两名成员只有一份替代品时，不重复占用来证明数量足够', () => {
  const original = evaluationPieces('甲');
  const secondary = evaluationPieces('乙');
  const shared = evaluationSoul('唯一替代', 1);
  const pools = [
    evaluationPool('甲', [replaceEvaluationSoul(original, shared)]),
    evaluationPool('乙', [replaceEvaluationSoul(secondary, shared)]),
  ];
  const inventory = [...original, ...secondary, shared];
  const states = new Map([
    ['甲-1', confirmed],
    ['乙-1', confirmed],
  ]);
  expect(reviewRemovalBatch(inventory, ['甲-1', '乙-1'], states, pools).status).toBe('no-witness');
});

it('替代品必须在当前库存且属性一致，不接受虚构候选', () => {
  const a = evaluationPieces('原');
  const fake = replaceEvaluationSoul(a, evaluationSoul('库存没有', 1));
  const states = new Map([['原-1', confirmed]]);
  expect(reviewRemovalBatch(a, ['原-1'], states, [evaluationPool('输出', [fake])]).status).toBe(
    'invalid',
  );
  const modified = evaluationPieces('原', { attackAdditionVal: 100 });
  expect(reviewRemovalBatch(a, ['原-1'], states, [evaluationPool('输出', [modified])]).status).toBe(
    'invalid',
  );
});

it('重复身份、重复批次、未知实例与首领资料缺失分开处理', () => {
  const a = evaluationPieces('原');
  const states = new Map([['原-1', confirmed]]);
  expect(reviewRemovalBatch([...a, a[0]], ['原-1'], states, []).status).toBe('invalid');
  expect(reviewRemovalBatch(a, ['原-1', '原-1'], states, []).status).toBe('invalid');
  expect(reviewRemovalBatch(a, ['不存在'], states, []).status).toBe('invalid');
  a[0].suitId = '300094';
  expect(reviewRemovalBatch(a, ['原-1'], states, []).status).toBe('needs-data');
});

it('预算内没有找到证据时仍保护，正面证据即使未证明最优也可限定复核', () => {
  const a = evaluationPieces('原');
  const spare = evaluationSoul('备', 1);
  const pools = [evaluationPool('输出', [replaceEvaluationSoul(a, spare), a])];
  const states = new Map([['原-1', confirmed]]);
  const review = reviewRemovalBatch([...a, spare], ['原-1'], states, pools, { maxVisited: 1 });
  expect(review.status).toBe('no-witness');
  expect(review.witness?.status).toBe('budget-without-solution');
  const completed = reviewRemovalBatch([...a, spare], ['原-1'], states, pools);
  expect(completed.witness?.selected[0].uids).not.toContain('原-1');
});

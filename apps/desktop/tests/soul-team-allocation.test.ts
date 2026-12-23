/** @file 验证真实候选重算、实例抢占、跨成员关系与候选范围内的联合寻优。 */
import { expect, it } from 'vitest';
import { allocateTeam } from '../src/features/soul-calculator/evaluation';
import {
  evaluationPieces,
  evaluationPool,
  evaluationSoul,
  replaceEvaluationSoul,
} from './soul-evaluation-fixtures';

it('首位式神放弃独占最优，才能让全部必需成员配出御魂', () => {
  /** shared 只能使用一次；甲有备选，乙没有。 */
  const shared = evaluationSoul('唯一御魂', 1, { attackAdditionVal: 100 });
  const a = replaceEvaluationSoul(evaluationPieces('甲'), shared);
  const b = replaceEvaluationSoul(evaluationPieces('乙'), shared);
  const alternate = replaceEvaluationSoul(
    a,
    evaluationSoul('甲备用', 1, { attackAdditionVal: 50 }),
  );
  const result = allocateTeam([evaluationPool('甲', [a, alternate]), evaluationPool('乙', [b])]);
  expect(result.status).toBe('optimal-in-pools');
  expect(result.selected[0].uids).toContain('甲备用');
  expect(new Set(result.selected.flatMap((item) => item.uids)).size).toBe(12);
  expect(result.scope).toBe('candidate-pools');
  expect(result.limitedPools).toBe(2);
});

it('按任务优先级而非不同角色分数相加优化', () => {
  const shared = evaluationSoul('共享', 1, { attackAdditionVal: 100 });
  const a = replaceEvaluationSoul(evaluationPieces('甲'), shared);
  const b = replaceEvaluationSoul(evaluationPieces('乙'), shared);
  const poolA = evaluationPool('甲', [
    a,
    replaceEvaluationSoul(a, evaluationSoul('甲次优', 1, { attackAdditionVal: 50 })),
  ]);
  const poolB = evaluationPool('乙', [
    b,
    replaceEvaluationSoul(b, evaluationSoul('乙次优', 1, { attackAdditionVal: 10 })),
  ]);
  expect(allocateTeam([poolA, poolB]).selected.map((item) => item.score)).toEqual([1100, 1010]);
  expect(allocateTeam([poolB, poolA]).selected.map((item) => item.score)).toEqual([1100, 1050]);
});

it('严格配速与最高攻击条件可同时限制成员，等号不被当成严格领先', () => {
  const a = evaluationPieces('甲', { attackAdditionVal: 100, speedAdditionVal: 40 });
  const b = evaluationPieces('乙', { attackAdditionVal: 50, speedAdditionVal: 40 });
  const pools = [evaluationPool('甲', [a]), evaluationPool('乙', [b])];
  const speed = {
    left: '甲',
    leftStat: 'speed',
    right: '乙',
    rightStat: 'speed',
    operator: 'gt',
  } as const;
  expect(allocateTeam(pools, { relations: [speed] }).status).toBe('no-solution-in-pools');
  expect(
    allocateTeam(pools, {
      relations: [
        { ...speed, operator: 'gte' },
        {
          left: '甲',
          leftStat: 'attack',
          right: '乙',
          rightStat: 'attack',
          operator: 'gte',
          offset: 50,
        },
      ],
    }).selected,
  ).toHaveLength(2);
  expect(
    allocateTeam(pools, { relations: [{ ...speed, operator: 'gte', offset: 1 }] }).selected,
  ).toHaveLength(0);
});

it('可表达低速顺序及显式比例关系，未知成员名称拒绝', () => {
  const pools = [
    evaluationPool('甲', [evaluationPieces('甲')]),
    evaluationPool('乙', [evaluationPieces('乙', { speedAdditionVal: 20 })]),
  ];
  expect(
    allocateTeam(pools, {
      relations: [
        { left: '甲', leftStat: 'speed', right: '乙', rightStat: 'speed', operator: 'lt' },
        {
          left: '甲',
          leftStat: 'speed',
          right: '乙',
          rightStat: 'speed',
          operator: 'lte',
          scale: 0.5,
          offset: 40,
        },
      ],
    }).selected,
  ).toHaveLength(2);
  expect(
    allocateTeam(pools, {
      relations: [
        { left: '未知', leftStat: 'speed', right: '乙', rightStat: 'speed', operator: 'gt' },
      ],
    }).status,
  ).toBe('invalid');
});

it('候选不足、外部占用与预算耗尽均保留准确范围', () => {
  const pool = evaluationPool('甲', [evaluationPieces('甲'), evaluationPieces('备选')]);
  expect(allocateTeam([pool], { excludedUids: ['甲-1', '备选-1'] }).status).toBe(
    'no-solution-in-pools',
  );
  expect(allocateTeam([pool], { maxVisited: 1 }).status).toBe('budget-without-solution');
  const partial = allocateTeam([pool], { maxVisited: 2 });
  expect(partial.status).toBe('feasible-in-pools');
  expect(partial.truncated).toBe(true);
  expect(partial.selected).toHaveLength(1);
  expect(allocateTeam([pool], { maxVisited: 0 }).status).toBe('invalid');
});

it('不跨库存快照、不接受同实例不同属性或重复任务', () => {
  const a = evaluationPool('甲', [evaluationPieces('同号')]);
  const b = evaluationPool('乙', [evaluationPieces('乙')]);
  b.profile.snapshotId = '另一账号/另一快照';
  expect(allocateTeam([a, b]).status).toBe('invalid');
  expect(allocateTeam([a, a]).status).toBe('invalid');
  const altered = evaluationPieces('同号', { attackAdditionVal: 50 });
  expect(allocateTeam([a, evaluationPool('乙', [altered])]).status).toBe('invalid');
});

it('保底线与硬条件剔除候选，缺资料不会作为零分正常方案', () => {
  const low = evaluationPieces('低');
  const high = evaluationPieces('高', { attackAdditionVal: 100 });
  const missing = evaluationPieces('缺失');
  missing[0].randomAttrs = null;
  const result = allocateTeam([evaluationPool('甲', [low, high, missing], 1100)]);
  expect(result.selected[0].score).toBe(1100);
  expect(result.rejected).toBe(2);
});

it('输入候选不被排序或改写，同一六件重复提供不重复消耗预算', () => {
  const pieces = evaluationPieces('完整');
  const copy = JSON.stringify(pieces);
  const result = allocateTeam([evaluationPool('甲', [pieces, [...pieces].reverse()])]);
  expect(result.visited).toBe(2);
  expect(JSON.stringify(pieces)).toBe(copy);
});

/** @file 验证互斥阵容允许复用、同时阵容不能复用，清理必须覆盖全部已声明场景。 */
import { expect, it } from 'vitest';
import { allocateTeam, reviewRemovalScenarios } from '../src/features/soul-calculator/evaluation';
import type { RemovalPieceState } from '../src/features/soul-calculator/evaluation';
import { evaluationPieces, evaluationPool } from './soul-evaluation-fixtures';

it('不同场景可共享同一套保留御魂，同一场景不能同时复用', () => {
  /** original 是待清理来源，shared 是互斥任务可共同使用的保留套装。 */
  const original = evaluationPieces('原');
  const shared = evaluationPieces('保留');
  const inventory = [...original, ...shared];
  const states = new Map([
    ['原-1', { locked: false, equipped: false, coverageComplete: true, protectedReasons: [] }],
  ]);
  const a = evaluationPool('输出甲', [shared]);
  const b = evaluationPool('输出乙', [shared]);
  const result = reviewRemovalScenarios(inventory, ['原-1'], states, [
    { id: '魂土', pools: [a] },
    { id: '逢魔', pools: [b] },
  ]);
  expect(result.status).toBe('reviewable-in-scope');
  expect(result.scenarios).toHaveLength(2);
  expect(
    reviewRemovalScenarios(inventory, ['原-1'], states, [{ id: '同场', pools: [a, b] }]).status,
  ).toBe('no-witness');
});

it('任一场景保底不可达或缺资料，不能用其他场景通过来覆盖', () => {
  const original = evaluationPieces('原');
  const shared = evaluationPieces('保留');
  const states = new Map([
    ['原-1', { locked: false, equipped: false, coverageComplete: true, protectedReasons: [] }],
  ]);
  const scenarios = [
    { id: '普通任务', pools: [evaluationPool('输出', [shared])] },
    { id: '高要求', pools: [evaluationPool('输出', [shared], 1100)] },
  ];
  expect(reviewRemovalScenarios([...original, ...shared], ['原-1'], states, scenarios).status).toBe(
    'no-witness',
  );
  delete scenarios[1].pools[0].floor;
  expect(reviewRemovalScenarios([...original, ...shared], ['原-1'], states, scenarios).status).toBe(
    'needs-data',
  );
});

it('空场景、重复名称和跨快照不生成清理证据', () => {
  const inventory = evaluationPieces('原');
  const states = new Map<string, RemovalPieceState>();
  const scenario = { id: '同名', pools: [evaluationPool('输出', [inventory])] };
  expect(reviewRemovalScenarios(inventory, ['原-1'], states, []).status).toBe('invalid');
  expect(reviewRemovalScenarios(inventory, ['原-1'], states, [scenario, scenario]).status).toBe(
    'invalid',
  );
  const other = { id: '另一场景', pools: [evaluationPool('输出', [inventory])] };
  other.pools[0].profile.snapshotId = '另一快照';
  expect(reviewRemovalScenarios(inventory, ['原-1'], states, [scenario, other]).status).toBe(
    'invalid',
  );
});

it('没有成员保底线的队伍只标为探索分配', () => {
  const pool = evaluationPool('探索', [evaluationPieces('方案')]);
  delete pool.floor;
  const result = allocateTeam([pool]);
  expect(result.unboundedTasks).toEqual(['探索']);
  expect(result.reasons.join('；')).toContain('不表示全员不退步');
});

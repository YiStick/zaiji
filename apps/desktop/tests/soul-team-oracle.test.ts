/** @file 用独立笛卡尔积枚举核对联合分配结果，验证实例冲突、保底与字典序剪枝。 */
import { expect, it } from 'vitest';
import { allocateTeam } from '../src/features/soul-calculator/evaluation';
import {
  evaluationPieces,
  evaluationPool,
  evaluationSoul,
  replaceEvaluationSoul,
} from './soul-evaluation-fixtures';

it.each(Array.from({ length: 32 }, (_, seed) => seed))('合成库存 %i 与穷举参照一致', (seed) => {
  /** choices 用多个确定样本覆盖可行与不可行的共享实例排列。 */
  const choices = Array.from({ length: 3 }, (_, task) =>
    Array.from({ length: 4 }, (_, choice) => choice).filter(
      (choice) => (seed + task * 3 + choice * 5) % (2 + (seed % 3)) !== 0,
    ),
  );
  const floors = choices.map((_, task) => 1010 + ((seed + task) % 3) * 10);
  /** pools 只共用第一号位，其他五件在任务间互不冲突。 */
  const pools = choices.map((list, task) =>
    evaluationPool(
      `任务${task}`,
      list.map((choice) =>
        replaceEvaluationSoul(
          evaluationPieces(`任务${task}`),
          evaluationSoul(`共享${choice}`, 1, { attackAdditionVal: (choice + 1) * 10 }),
        ),
      ),
      floors[task],
    ),
  );
  /** cartesian 独立生成全部组合，再统一过滤，避免复用生产搜索实现。 */
  const cartesian = choices.reduce<number[][]>(
    (rows, list) => rows.flatMap((row) => list.map((choice) => [...row, choice])),
    [[]],
  );
  const feasible = cartesian.filter(
    (row) =>
      new Set(row).size === 3 &&
      row.every((choice, task) => 1000 + (choice + 1) * 10 >= floors[task]),
  );
  feasible.sort((left, right) => {
    for (let index = 0; index < left.length; index++) {
      if (left[index] !== right[index]) return right[index] - left[index];
    }
    return 0;
  });
  /** expected 与 actual 都保留输入任务顺序。 */
  const expected = feasible[0]?.map((choice) => 1000 + (choice + 1) * 10) ?? [];
  const actual = allocateTeam(pools, { maxVisited: 100000 });
  expect(actual.selected.map((item) => item.score)).toEqual(expected);
  expect(actual.truncated).toBe(false);
  expect(actual.status).toBe(expected.length ? 'optimal-in-pools' : 'no-solution-in-pools');
});

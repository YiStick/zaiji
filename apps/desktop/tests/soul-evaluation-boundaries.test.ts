/** @file 验证规则参数、硬条件缺口和证明范围边界，不把非法输入当零收益或正常无解。 */
import { expect, it } from 'vitest';
import {
  allocateTeam,
  evaluateLoadout,
  reviewRemovalBatch,
} from '../src/features/soul-calculator/evaluation';
import { evaluationPieces, evaluationPool, evaluationProfile } from './soul-evaluation-fixtures';

it.each([
  ['下限非有限', NaN, null],
  ['上限非有限', null, Infinity],
  ['区间反转', 2, 1],
] as const)('%s 会明确拒绝', (_, min, max) => {
  /** profile 保留真实数值边界而非显示字符串。 */
  const profile = evaluationProfile('边界', { constraints: [{ metric: 'crit', min, max }] });
  expect(evaluateLoadout(evaluationPieces('值'), profile).status).toBe('invalid');
});

it('无任务标识、非法基础和额外属性、非法套装件数不进入计算', () => {
  /** cases 分别模拟不同输入层次的损坏，彼此使用独立任务。 */
  const cases = [
    evaluationProfile(),
    evaluationProfile(),
    evaluationProfile(),
    evaluationProfile(),
  ];
  cases[0].snapshotId = '';
  cases[1].options.base.attack = NaN;
  cases[2].options.extra.attack = Infinity;
  cases[3].options.sets = [{ id: '300010', count: 7 }];
  for (const profile of cases)
    expect(evaluateLoadout(evaluationPieces('值'), profile).status).toBe('invalid');
});

it('额外暴击非法与目标溢出不变成可用高分', () => {
  const profile = evaluationProfile();
  profile.target = { kind: 'ordinary-expectation', source: 'attack', critBonus: NaN };
  expect(evaluateLoadout(evaluationPieces('值'), profile).status).toBe('invalid');
  profile.target = { kind: 'metric', metric: 'damage' };
  profile.options.base.attack = Number.MAX_VALUE;
  expect(evaluateLoadout(evaluationPieces('值'), profile).status).toBe('invalid');
});

it('未达条件保留具体实际值，非法等级与固定主属性缺失不被忽略', () => {
  const profile = evaluationProfile('硬条件', {
    sets: [{ id: '300030', count: 4 }],
    constraints: [{ metric: 'speed', min: 150, max: null }],
  });
  const result = evaluateLoadout(evaluationPieces('值'), profile);
  expect(result.status).toBe('infeasible');
  expect(result.reasons.join('；')).toContain('实际 100');
  expect(result.reasons.join('；')).toContain('实际 0 件');
  const pieces = evaluationPieces('等级');
  pieces[0].strongLevel = -1;
  expect(evaluateLoadout(pieces, profile).status).toBe('incomplete');
});

it('空队伍、非法关系比例和非法保底指标返回输入错误', () => {
  expect(allocateTeam([]).status).toBe('invalid');
  const pool = evaluationPool('甲', [evaluationPieces('甲')]);
  expect(
    allocateTeam([pool], {
      relations: [
        {
          left: '甲',
          leftStat: 'speed',
          right: '甲',
          rightStat: 'speed',
          operator: 'gte',
          scale: NaN,
        },
      ],
    }).status,
  ).toBe('invalid');
  pool.floor = Infinity;
  expect(allocateTeam([pool]).status).toBe('invalid');
});

it('即使有已找到的保留证据，也只允许已声明面板任务的人工复核', () => {
  const inventory = [...evaluationPieces('原'), ...evaluationPieces('备')];
  const pool = evaluationPool('输出', [inventory.slice(6)]);
  const states = new Map([
    ['原-1', { locked: false, equipped: false, coverageComplete: true, protectedReasons: [] }],
  ]);
  const result = reviewRemovalBatch(inventory, ['原-1'], states, [pool]);
  expect(result.status).toBe('reviewable-in-scope');
  expect(result.scope).toBe('declared-panel-tasks');
  expect(result.witness?.scope).toBe('candidate-pools');
});

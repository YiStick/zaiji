/** @file 检查单式神规则的实际面板、硬约束、身份和旧新提升分类。 */
import { expect, it } from 'vitest';
import { compareLoadouts, evaluateLoadout } from '../src/features/soul-calculator/evaluation';
import {
  evaluationPieces,
  evaluationProfile,
  evaluationSoul,
  replaceEvaluationSoul,
} from './soul-evaluation-fixtures';

it('重算百分比与固定攻击，并返回实际更换数和提升幅度', () => {
  /** before、after 只替换一颗真实实例，不能靠修改旧实例数值提高分数。 */
  const before = evaluationPieces('旧');
  const after = replaceEvaluationSoul(
    before,
    evaluationSoul('新-1', 1, { attackAdditionRate: 0.1, attackAdditionVal: 50 }),
  );
  const report = compareLoadouts(before, after, evaluationProfile());
  expect(report.status).toBe('improved');
  expect(report.delta).toBe(150);
  expect(report.relative).toBe(0.15);
  expect(report.panelDelta.attack).toBe(150);
  expect(report.changedPieces).toBe(1);
});

it('修复暴击硬条件单独分类，不用较高的旧攻击冒充合格基准', () => {
  const before = evaluationPieces('旧', { attackAdditionVal: 500 });
  const after = replaceEvaluationSoul(
    before,
    evaluationSoul('补暴', 1, { critRateAdditionVal: 0.9 }),
  );
  const report = compareLoadouts(
    before,
    after,
    evaluationProfile('输出', {
      constraints: [{ metric: 'crit', min: 1, max: null }],
    }),
  );
  expect(report.status).toBe('requirements-restored');
  expect(report.delta).toBeNull();
  expect(report.relative).toBeNull();
});

it('攻击更高但暴击不达标的新方案被拒绝', () => {
  const before = evaluationPieces('旧', { critRateAdditionVal: 0.9 });
  const after = replaceEvaluationSoul(
    before,
    evaluationSoul('未满暴', 1, { attackAdditionVal: 999 }),
  );
  const report = compareLoadouts(
    before,
    after,
    evaluationProfile('输出', {
      constraints: [{ metric: 'crit', min: 1, max: null }],
    }),
  );
  expect(report.status).toBe('candidate-rejected');
  expect(report.delta).toBeNull();
});

it('普通暴击期望限定概率但保留原始溢出暴击', () => {
  const profile = evaluationProfile();
  profile.target = { kind: 'ordinary-expectation', source: 'attack', critBonus: 0 };
  const lower = evaluateLoadout(
    evaluationPieces('八成', { critRateAdditionVal: 0.7, critPowerAdditionVal: 1 }),
    profile,
  );
  const overflow = evaluateLoadout(
    evaluationPieces('溢出', { critRateAdditionVal: 1.1, critPowerAdditionVal: 1 }),
    profile,
  );
  expect(lower.score).toBeCloseTo(2200, 10);
  expect(overflow.score).toBe(2500);
  expect(overflow.panel?.crit).toBeCloseTo(1.2);
  expect(overflow.scope).toBe('panel');
});

it('持平与退步独立报告，显示舍入不能掩盖真实差异', () => {
  const before = evaluationPieces('旧', { attackAdditionVal: 100 });
  const after = replaceEvaluationSoul(
    before,
    evaluationSoul('新', 1, { attackAdditionVal: 99.9999 }),
  );
  expect(compareLoadouts(before, before, evaluationProfile()).status).toBe('equal');
  expect(compareLoadouts(before, after, evaluationProfile()).status).toBe('regressed');
});

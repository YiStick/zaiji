/** @file 验证配装身份、位置、属性缺失和筛选范围，拒绝伪完整面板。 */
import { expect, it } from 'vitest';
import { compareLoadouts, evaluateLoadout } from '../src/features/soul-calculator/evaluation';
import {
  evaluationPieces,
  evaluationProfile,
  evaluationSoul,
  replaceEvaluationSoul,
} from './soul-evaluation-fixtures';

it.each(['hp', 'defense'] as const)('普通期望能选择 %s 来源而非固定采用攻击', (source) => {
  const profile = evaluationProfile();
  profile.target = { kind: 'ordinary-expectation', source, critBonus: 0.9 };
  const result = evaluateLoadout(evaluationPieces('来源'), profile);
  expect(result.score).toBe(result.panel![source] * 1.5);
});

it('基准为零时不制造无穷百分比，缺资料时也不报提升', () => {
  const before = evaluationPieces('零');
  const after = replaceEvaluationSoul(before, evaluationSoul('加攻', 1, { attackAdditionVal: 10 }));
  const profile = evaluationProfile('零基准', {
    base: { ...evaluationProfile().options.base, attack: 0 },
  });
  expect(compareLoadouts(before, after, profile).relative).toBeNull();
  expect(compareLoadouts(before.slice(1), after, profile).status).toBe('not-comparable');
});

it('同一实例属性被偷偷替换时拒绝对比', () => {
  const before = evaluationPieces('同号');
  const after = replaceEvaluationSoul(
    before,
    evaluationSoul('同号-1', 1, { attackAdditionVal: 999 }),
  );
  expect(compareLoadouts(before, after, evaluationProfile()).status).toBe('not-comparable');
});

it.each([
  [
    '重复实例',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[1].uid = pieces[0].uid;
    },
    'invalid',
  ],
  [
    '重复位置',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[1].equipId = pieces[0].equipId;
    },
    'invalid',
  ],
  [
    '缺身份',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      delete pieces[0].uid;
    },
    'incomplete',
  ],
  [
    '不安全身份',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].uid = Number.MAX_SAFE_INTEGER + 1;
    },
    'incomplete',
  ],
  [
    '首领缺固有属性',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].suitId = '300094';
    },
    'incomplete',
  ],
  [
    '未知属性',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].randomAttrs = { unknown: 1 };
    },
    'incomplete',
  ],
  [
    '未知套装',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].suitId = '未知';
    },
    'incomplete',
  ],
  [
    '继承属性名不是套装',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].suitId = 'constructor';
    },
    'incomplete',
  ],
  [
    '空主属性不代表主属性为零',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].baseAttrs = {};
    },
    'incomplete',
  ],
  [
    '非有限数',
    (pieces: ReturnType<typeof evaluationPieces>) => {
      pieces[0].randomAttrs = { attackAdditionVal: NaN };
    },
    'incomplete',
  ],
] as const)('%s 不被当作正常面板', (_, mutate, status) => {
  const pieces = evaluationPieces('边界');
  mutate(pieces);
  expect(evaluateLoadout(pieces, evaluationProfile()).status).toBe(status);
});

it('同属性不同实例可以分别存在，数字与字符串同实例号不能重复占位', () => {
  const pieces = evaluationPieces('实例');
  expect(evaluateLoadout(pieces, evaluationProfile()).status).toBe('valid');
  pieces[0].uid = 1;
  pieces[1].uid = '1';
  expect(evaluateLoadout(pieces, evaluationProfile()).status).toBe('invalid');
});

it('主属性、固定御魂、星级与强化范围均参与可行性', () => {
  const pieces = evaluationPieces('条件');
  const profile = evaluationProfile('条件', { mainAttrs: { 2: ['speedAdditionVal'] } });
  expect(evaluateLoadout(pieces, profile).status).toBe('infeasible');
  profile.options.mainAttrs = {};
  profile.requiredUids = ['不存在的固定实例'];
  expect(evaluateLoadout(pieces, profile).status).toBe('infeasible');
  delete profile.requiredUids;
  pieces[0].strongLevel = 14;
  expect(evaluateLoadout(pieces, profile).status).toBe('infeasible');
  pieces[0].strongLevel = 15;
  pieces[0].equipId = 110005;
  expect(evaluateLoadout(pieces, profile).status).toBe('infeasible');
});

it('助势完整六件效果缺模型时阻止完整面板评价', () => {
  const pieces = evaluationPieces('助势');
  for (const piece of pieces) piece.suitId = '300105';
  expect(evaluateLoadout(pieces, evaluationProfile()).status).toBe('incomplete');
});

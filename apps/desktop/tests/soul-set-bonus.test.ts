/** @file 检查普通套装加成、满暴限制及剪枝边界。 */
import { expect, it } from 'vitest';
import type { SearchOptions } from '../src/features/soul-calculator/model/search';
import { emptyBonus, searchSouls } from '../src/features/soul-calculator/model/search';
import type { SoulRecord } from '../src/shared/types/account-types';

/** 六件破势；除裸面板外每件提供 13% 暴击。 */
const souls: SoulRecord[] = Array.from({ length: 6 }, (_, slot) => ({
  uid: String(slot),
  equipId: (slot + 11) * 10000 + 6,
  suitId: 300030,
  strongLevel: 15,
  baseAttrs: {},
  randomAttrs: { critRateAdditionVal: 0.13 },
}));
/** 素材式神面板和满暴条件。 */
const options: SearchOptions = {
  base: {
    attack: 4154,
    hp: 11735,
    defense: 494,
    speed: 112,
    crit: 0.12,
    critDamage: 1.5,
    effectHit: 0,
    effectResist: 0,
  },
  extra: emptyBonus,
  metric: 'damage',
  constraints: [{ metric: 'crit', min: 1, max: null }],
  sets: [{ id: '300030', count: 6 }],
  mainAttrs: {},
  maxLevel: true,
  limit: 1000,
};

it('六件破势提供两次两件套暴击，满暴条件按加成后的面板判断', () => {
  const result = searchSouls(souls, options);
  expect(result.truncated).toBe(false);
  expect(result.result?.panel.crit).toBeCloseTo(1.2);
  expect(result.result?.value).toBeCloseTo(4154 * 1.5);
});

it('四件破势只提供一次两件套暴击，并能使方案达到满暴', () => {
  /** 后两个位置使用没有套装属性的测试御魂。 */
  const mixed = souls.map((soul, index) => (index < 4 ? soul : { ...soul, suitId: 'unknown' }));
  const result = searchSouls(mixed, { ...options, sets: [{ id: '300030', count: 4 }] });
  expect(result.result?.panel.crit).toBeCloseTo(1.05);
  expect(result.truncated).toBe(false);
});

it('按截图中的裸攻击与御魂属性重算，并计入破势暴击', () => {
  /** 图中数值已经四舍五入，因此只核对可见精度范围。 */
  const attrs = [
    {
      main: { attackAdditionVal: 486 },
      sub: { attackAdditionVal: 23, critRateAdditionVal: 0.161 },
    },
    {
      main: { attackAdditionRate: 0.55 },
      sub: {
        attackAdditionRate: 0.1387,
        critRateAdditionVal: 0.0289,
        critPowerAdditionVal: 0.0708,
      },
    },
    {
      main: { defenseAdditionVal: 104 },
      sub: { attackAdditionRate: 0.0796, critRateAdditionVal: 0.0242, critPowerAdditionVal: 0.141 },
    },
    {
      main: { attackAdditionRate: 0.55 },
      sub: {
        attackAdditionRate: 0.0568,
        critRateAdditionVal: 0.0799,
        critPowerAdditionVal: 0.1106,
      },
    },
    {
      main: { maxHpAdditionVal: 2052 },
      sub: { critRateAdditionVal: 0.0275, critPowerAdditionVal: 0.2184 },
    },
    {
      main: { critRateAdditionVal: 0.55 },
      sub: { attackAdditionVal: 96.44, critRateAdditionVal: 0.0242, critPowerAdditionVal: 0.1055 },
    },
  ];
  const pieces: SoulRecord[] = attrs.map((attr, index) => ({
    uid: String(index),
    equipId: (index + 11) * 10000 + 6,
    suitId: index < 4 ? 300030 : 300052,
    singleAttr: index < 4 ? null : 4,
    strongLevel: 15,
    baseAttrs: attr.main,
    randomAttrs: attr.sub,
  }));
  const result = searchSouls(pieces, {
    ...options,
    sets: [
      { id: '300030', count: 4 },
      { id: '300052', count: 2 },
    ],
  });
  expect(result.result?.panel.attack).toBeCloseTo(10471.6054);
  expect(result.result?.panel.crit).toBeCloseTo(1.3257);
  expect(result.result?.panel.critDamage).toBeCloseTo(2.1463);
  expect(result.truncated).toBe(false);
});

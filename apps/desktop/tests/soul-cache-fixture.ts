/** @file 结果缓存与弹框测试使用的虚构六件配装，不包含真实账号数据。 */
import type { CachedCalculation } from '../src/features/soul-calculator/model/result-cache';
import type { SearchOutcome } from '../src/features/soul-calculator/model/search-types';

/** 八项面板与六件按号位排列的御魂。 */
export const cachedOutcome: SearchOutcome = {
  result: null,
  results: [
    {
      value: 3000,
      panel: {
        attack: 1000,
        hp: 10000,
        defense: 500,
        speed: 112,
        crit: 1,
        critDamage: 3,
        effectHit: 0,
        effectResist: 0,
      },
      pieces: Array.from({ length: 6 }, (_, index) => ({
        uid: `virtual-${index}`,
        equipId: (index + 11) * 10000 + 6,
        suitId: 300030,
        strongLevel: 15,
        baseAttrs: { attackAdditionVal: 1 },
        randomAttrs: {},
      })),
    },
  ],
  checked: 25,
  truncated: false,
  incomplete: 0,
};
/** 可独立序列化的口径。 */
export const cachedCalculation: CachedCalculation = {
  version: 1,
  computedAt: '2026-11-06T00:00:00Z',
  accountLabel: '虚构缓存角色',
  heroLabel: '须佐之男 · 6 星 40 级 · 已觉醒',
  metric: 'damage',
  signature: 'virtual',
  conditions: ['范围：全部星级'],
  outcome: cachedOutcome,
};

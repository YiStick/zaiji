/** @file 散件搜索的虚构大库存，高伤害低暴击候选在前，关键暴击主属性在末尾。 */
import type { SoulRecord } from '../src/shared/types/account-types';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';

/** 默认须佐之男裸面板、散件、满暴和前十五套请求。 */
export const scatterOptions: SearchOptions = {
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
  sets: [],
  mainAttrs: {},
  maxLevel: true,
  limit: 1000000,
  resultLimit: 15,
};

/** 构造有明确满暴解、但多数高伤害候选不达标的库存。@param size 每位置低暴击御魂数。@returns 虚构实例，不含真实账号数据。 */
export function scatterInventory(size = 96): SoulRecord[] {
  return Array.from({ length: 6 }, (_, slot) =>
    Array.from({ length: size + 1 }, (_, index) => {
      const critical = index === size;
      const baseAttrs =
        slot === 0
          ? { attackAdditionVal: 486 }
          : slot === 1 || slot === 3
            ? { attackAdditionRate: 0.55 }
            : slot === 2
              ? { defenseAdditionVal: 104 }
              : slot === 4
                ? { maxHpAdditionVal: 2052 }
                : critical
                  ? { critRateAdditionVal: 0.55 }
                  : { critPowerAdditionVal: 0.89 };
      return {
        uid: `scatter-${slot}-${index}`,
        equipId: (11 + slot) * 10000 + 6,
        strongLevel: 15,
        suitId: index % 2 ? 300030 : 300048,
        baseAttrs,
        randomAttrs: {
          critRateAdditionVal: critical ? 0.18 : 0.01 + index / 100000,
          critPowerAdditionVal: critical ? 0.02 : 0.2,
          attackAdditionRate: critical ? 0.01 : 0.15 + index / 10000,
        },
      };
    }),
  ).flat();
}

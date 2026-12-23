/** @file 独立穷举全部729组并对照新剪枝的前十五套，验证套装、目标与双向约束不漏解。 */
import { expect, it } from 'vitest';
import { searchSouls } from '../src/features/soul-calculator/model/search';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';
import type { SoulRecord } from '../src/shared/types/account-types';
import { scatterOptions } from './soul-scatter-fixture';

/** 虚构三种套装，包含普通攻击、暴击套和无加成套。 */
const slots: SoulRecord[][] = Array.from({ length: 6 }, (_, position) =>
  [0, 1, 2].map((choice) => ({
    uid: `enumeration-${position}-${choice}`,
    equipId: (position + 11) * 10000 + 6,
    suitId: choice === 0 ? 300030 : choice === 1 ? 300048 : 'unknown',
    strongLevel: 15,
    baseAttrs: { attackAdditionRate: 0.03 * (position + choice), maxHpAdditionRate: 0.02 * choice },
    randomAttrs: {
      attackAdditionVal: 15 + choice * 21,
      critRateAdditionVal: 0.07 + choice * 0.05,
      critPowerAdditionVal: 0.23 - choice * 0.05,
      speedAdditionVal: position + choice,
    },
  })),
);

/** 不调用搜索器和套装函数进行完整枚举。@param options 目标、范围及套装条件。@returns 独立核算的前十五个分数。 */
function expectedValues(options: SearchOptions): number[] {
  const values: number[] = [];
  for (let number = 0; number < 729; number++) {
    let cursor = number;
    const pieces = slots.map((slot) => {
      const item = slot[cursor % 3];
      cursor = Math.floor(cursor / 3);
      return item;
    });
    if (
      options.sets.some(
        (set) => pieces.filter((piece) => String(piece.suitId) === set.id).length < set.count,
      )
    )
      continue;
    const bonus = { ...options.extra };
    for (const item of pieces) {
      bonus.attackRate += Number(item.baseAttrs!.attackAdditionRate);
      bonus.hpRate += Number(item.baseAttrs!.maxHpAdditionRate);
      bonus.attack += Number(item.randomAttrs!.attackAdditionVal);
      bonus.crit += Number(item.randomAttrs!.critRateAdditionVal);
      bonus.critDamage += Number(item.randomAttrs!.critPowerAdditionVal);
      bonus.speed += Number(item.randomAttrs!.speedAdditionVal);
    }
    for (const id of [300030, 300048]) {
      const count = pieces.filter((piece) => piece.suitId === id).length;
      if (count >= 2) bonus[id === 300030 ? 'crit' : 'attackRate'] += 0.15 * (count === 6 ? 2 : 1);
    }
    const panel = {
      ...options.base,
      attack: options.base.attack * (1 + bonus.attackRate) + bonus.attack,
      hp: options.base.hp * (1 + bonus.hpRate) + bonus.hp,
      speed: options.base.speed + bonus.speed,
      crit: options.base.crit + bonus.crit,
      critDamage: options.base.critDamage + bonus.critDamage,
    };
    const metric = (key: string) =>
      key === 'damage'
        ? panel.attack * panel.critDamage
        : key === 'healing'
          ? panel.hp * panel.critDamage
          : key === 'defenseDamage'
            ? panel.defense * panel.critDamage
            : panel[key as keyof typeof panel];
    if (
      options.constraints.some(
        (rule) =>
          (rule.min != null && metric(rule.metric) + 1e-12 < rule.min) ||
          (rule.max != null && metric(rule.metric) - 1e-12 > rule.max),
      )
    )
      continue;
    values.push(metric(options.metric));
  }
  return values.sort((a, b) => b - a).slice(0, 15);
}

it('散件和四件套、乘积目标和线性目标、负加成与双向区间均与完整穷举一致', () => {
  for (const metric of ['damage', 'healing', 'defenseDamage', 'speed'] as const)
    for (const attack of [0, -20])
      for (const sets of [[], [{ id: '300030', count: 4 }]]) {
        const options: SearchOptions = {
          ...scatterOptions,
          metric,
          sets,
          extra: { ...scatterOptions.extra, attack },
          constraints: [
            { metric: 'crit', min: 0.7, max: 1.05 },
            { metric: 'speed', min: 127, max: 135 },
          ],
        };
        const expected = expectedValues(options);
        const result = searchSouls(slots.flat(), options);
        expect(result.truncated).toBe(false);
        expect(result.results).toHaveLength(expected.length);
        result.results!.forEach((entry, index) =>
          expect(entry.value).toBeCloseTo(expected[index], 8),
        );
      }
});

/** @file 验证整队防抢占联合求解、冲突残余补搜与跨成员配速/面板约束。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { searchTeamSouls } from '../src/features/soul-calculator/evaluation';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import type { PanelStats } from '../src/features/soul-calculator/model/panel';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';

const standardBase: PanelStats = {
  attack: 3200,
  hp: 11500,
  defense: 420,
  speed: 110,
  crit: 0.1,
  critDamage: 1.5,
  effectHit: 0,
  effectResist: 0,
};

const slotMainAttrs: Record<number, Record<string, number>> = {
  1: { attackAdditionVal: 486 },
  2: { attackAdditionRate: 0.55 },
  3: { defenseAdditionVal: 104 },
  4: { attackAdditionRate: 0.55 },
  5: { maxHpAdditionVal: 2052 },
  6: { critRateAdditionVal: 0.55 },
};

/** 构造六星满级御魂。@param uid 实例号。@param pos 号位。@param suitId 套装。@param attrs 副属性。 */
function soul(uid: string, pos: number, suitId: number, attrs: Record<string, number>): SoulRecord {
  return {
    uid,
    equipId: (10 + pos) * 10000 + 6,
    suitId,
    strongLevel: 15,
    inHero: false,
    inPlan: false,
    baseAttrs: slotMainAttrs[pos],
    randomAttrs: attrs,
  };
}

/** 构造单人搜索参数。@param overrides 覆盖项。 */
function memberOptions(overrides: Partial<SearchOptions> = {}): SearchOptions {
  return {
    base: standardBase,
    extra: emptyBonus,
    metric: 'damage',
    constraints: [],
    sets: [],
    mainAttrs: {},
    maxLevel: true,
    sixStarOnly: true,
    limit: 50000,
    resultLimit: 15,
    ...overrides,
  };
}

describe('整队防抢占联合配装与跨成员配速约束', () => {
  it('5 人整队严格不共用任何御魂，且满足跨成员相对速度与攻击顺序', () => {
    const inventory: SoulRecord[] = [];
    for (let copy = 0; copy < 6; copy++) {
      for (let pos = 1; pos <= 6; pos++) {
        inventory.push(
          soul(`s-${copy}-${pos}`, pos, copy % 2 === 0 ? 300030 : 300010, {
            speedAdditionVal: 2 + copy * 4,
            attackAdditionVal: 100 + copy * 80,
            critRateAdditionVal: 0.15,
            critPowerAdditionVal: 0.15,
          }),
        );
      }
    }
    const outcome = searchTeamSouls(inventory, {
      snapshotId: 'snap-5',
      members: [
        { id: 'm1', name: '一速拉条', options: memberOptions({ metric: 'speed' }) },
        { id: 'm2', name: '二速增伤', options: memberOptions({ metric: 'speed' }) },
        { id: 'm3', name: '主输出', options: memberOptions({ metric: 'damage' }) },
        { id: 'm4', name: '副输出', options: memberOptions({ metric: 'damage' }) },
        { id: 'm5', name: '尾速打火', options: memberOptions({ metric: 'hp' }) },
      ],
      relations: [
        { left: 'm1', leftStat: 'speed', right: 'm2', rightStat: 'speed', operator: 'gt' },
        { left: 'm2', leftStat: 'speed', right: 'm3', rightStat: 'speed', operator: 'gt' },
        { left: 'm3', leftStat: 'attack', right: 'm4', rightStat: 'attack', operator: 'gt' },
      ],
    });
    expect(outcome.allocation.status).toMatch(/optimal|feasible/);
    expect(outcome.allocation.selected).toHaveLength(5);
    expect(new Set(outcome.allocation.selected.flatMap((entry) => entry.uids)).size).toBe(30);
    const byId = new Map(outcome.allocation.selected.map((e) => [e.profileId, e.panel!]));
    expect(byId.get('m1')!.speed).toBeGreaterThan(byId.get('m2')!.speed);
    expect(byId.get('m2')!.speed).toBeGreaterThan(byId.get('m3')!.speed);
    expect(byId.get('m3')!.attack).toBeGreaterThan(byId.get('m4')!.attack);
  });

  it('初始前 K 套全部抢占同一神装时，自动触发残余库存补搜并找到整队解', () => {
    const inventory: SoulRecord[] = [];
    for (let pos = 1; pos <= 6; pos++) {
      inventory.push(soul(`god-${pos}`, pos, 300030, { attackAdditionVal: 5000 }));
      for (let idx = 0; idx < 3; idx++) {
        inventory.push(
          soul(`alt-${pos}-${idx}`, pos, 300030, { attackAdditionVal: 100 + idx * 20 }),
        );
      }
    }
    const outcome = searchTeamSouls(inventory, {
      snapshotId: 'snap-conflict',
      candidateLimit: 2,
      members: [
        { id: 'dps1', name: '主输出', options: memberOptions({ metric: 'attack' }) },
        { id: 'dps2', name: '副输出', options: memberOptions({ metric: 'attack' }) },
      ],
    });
    expect(outcome.usedResidualExpansion).toBe(true);
    expect(outcome.allocation.selected).toHaveLength(2);
    expect(new Set(outcome.allocation.selected.flatMap((item) => item.uids)).size).toBe(12);
    expect(outcome.allocation.selected[0].panel!.attack).toBeGreaterThan(
      outcome.allocation.selected[1].panel!.attack,
    );
  });
});

/** @file 覆盖御魂计算器硬条件缺口解释与阵容交接严格解码边界。 */
import { describe, expect, it } from 'vitest';
import type { SoulRecord } from '../src/shared/types/account-types';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import { decodeLineupHandoff } from '../src/features/soul-calculator/model/lineup-handoff';
import { loadoutConstraintReasons } from '../src/features/soul-calculator/model/loadout-constraints';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import type { SearchOptions } from '../src/features/soul-calculator/model/search-types';

describe('loadoutConstraintReasons 与 decodeLineupHandoff 边界', () => {
  it('loadoutConstraintReasons 覆盖全部硬条件与固定实例缺口提示', () => {
    const pieces: SoulRecord[] = [
      {
        uid: 'bad-1',
        suitId: 300048,
        equipId: 110005,
        strongLevel: 12,
        inHero: true,
        inPlan: true,
        baseAttrs: { maxHpAdditionVal: 100 },
      },
      {
        uid: 'ok-2',
        suitId: 300030,
        equipId: 120006,
        strongLevel: 15,
        inHero: false,
        inPlan: false,
        baseAttrs: { speedAdditionVal: 57 },
      },
    ];
    const options: SearchOptions = {
      base: blankPanel,
      extra: emptyBonus,
      metric: 'damage',
      constraints: [{ metric: 'crit', min: 1, max: null }],
      sets: [{ id: '300048', count: 4 }],
      setGroups: [{ direction: '首领御魂', count: 2 }],
      mainAttrs: { 1: ['attackAdditionVal'] },
      maxLevel: true,
      sixStarOnly: true,
      unequippedOnly: true,
      excludeInPlan: true,
      excludedUids: ['bad-1'],
      limit: 10,
    };
    const reasons = loadoutConstraintReasons(
      { pieces, panel: { ...blankPanel, crit: 0.8 }, value: 1000 },
      {
        id: 'p1',
        snapshotId: 'snap-1',
        target: { kind: 'metric', metric: 'damage' },
        options,
        requiredUids: ['must-have'],
      },
    );
    expect(reasons.some((r) => r.includes('crit'))).toBe(true);
    expect(reasons.some((r) => r.includes('套装 300048'))).toBe(true);
    expect(reasons.some((r) => r.includes('未满足套装方向要求'))).toBe(true);
    expect(reasons.some((r) => r.includes('主属性不在指定范围内'))).toBe(true);
    expect(reasons.some((r) => r.includes('未强化至 15 级'))).toBe(true);
    expect(reasons.some((r) => r.includes('仅六星'))).toBe(true);
    expect(reasons.some((r) => r.includes('已排除御魂'))).toBe(true);
    expect(reasons.some((r) => r.includes('仅未装备'))).toBe(true);
    expect(reasons.some((r) => r.includes('已在预设/方案中占用'))).toBe(true);
    expect(reasons.some((r) => r.includes('缺少指定固定实例'))).toBe(true);
  });

  it('decodeLineupHandoff 覆盖完整 base/extra/damageOptions 解码与畸形输入拦截', () => {
    expect(decodeLineupHandoff(null)).toBeNull();
    expect(decodeLineupHandoff({ version: 2, members: [] })).toBeNull();
    expect(
      decodeLineupHandoff({ version: 1, lineupTitle: '空', createdAt: 't', members: [] }),
    ).toBeNull();

    const full = decodeLineupHandoff({
      version: 1,
      lineupTitle: '测试完整解码',
      variantName: '低配',
      createdAt: '2026-11-30T00:00:00Z',
      source: 'team-presets',
      mode: 'team',
      excludedUids: ['u1', 123],
      members: [
        {
          id: 'm1',
          heroId: '361',
          heroName: '阿修罗',
          star: 6,
          level: 40,
          awake: 'unawakened',
          base: { ...blankPanel, attack: 3400 },
          extra: { attackRate: 0.2, critDamage: -1 },
          metric: 'damage',
          sets: [
            { id: '300048', count: 4 },
            { id: 'bad', count: 9 },
          ],
          setGroups: [
            { direction: '首领御魂', count: 2 },
            { direction: '无效', count: 2 },
          ],
          mainAttrs: { '2': ['speedAdditionVal', 99], '4': 'bad' },
          constraints: [
            { metric: 'crit', min: 1, max: null },
            { metric: 'speed', min: 200, max: 100 },
            { metric: 'invalid', min: 1, max: 2 },
          ],
          damageBonusMode: 'with-set-bonus',
          damageBonusOptions: { kyokotsuOrbs: 6 },
          floor: 24000,
          requiredUids: ['req-1'],
          note: '备注',
        },
      ],
    });
    expect(full?.members[0].base?.attack).toBe(3400);
    expect(full?.members[0].extra).toEqual({ attackRate: 0.2 });
    expect(full?.members[0].damageBonusOptions).toEqual({ kyokotsuOrbs: 6 });
    expect(full?.members[0].constraints).toHaveLength(1);
    expect(full?.members[0].sets).toEqual([{ id: '300048', count: 4 }]);
  });
});

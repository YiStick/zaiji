/** @file 补齐御魂计算器交接解码、计算上下文摘要与占用御魂提取的全边界分支覆盖。 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot } from '../src/shared/types/account-types';
import { calculationContext } from '../src/features/soul-calculator/model/calculation-context';
import { blankPanel } from '../src/features/soul-calculator/model/config';
import { decodeLineupHandoff } from '../src/features/soul-calculator/model/lineup-handoff';
import { emptyBonus } from '../src/features/soul-calculator/model/panel';
import { collectSnapshotOccupiedUids } from '../src/features/soul-calculator/model/soul-filters';

describe('soul-calculator 纯模型分支覆盖冲刺', () => {
  it('decodeLineupHandoff 覆盖畸形顶层/成员/面板/额外属性/约束/方向组/增伤与枚举回退', () => {
    expect(decodeLineupHandoff({ version: 1, members: [] })).toBeNull();
    expect(
      decodeLineupHandoff({
        version: 1,
        lineupTitle: 123,
        createdAt: 't',
        members: [],
      }),
    ).toBeNull();

    /** 构造混合非法成员与含各种回退字段的合法成员。 */
    const decoded = decodeLineupHandoff({
      version: 1,
      createdAt: '2026-12-01T00:00:00Z',
      lineupTitle: '边界测试',
      source: 'unknown-source',
      mode: 'single',
      members: [
        { id: '   ', heroName: 'A', metric: 'damage' },
        { id: 'm-bad-name', heroName: '', metric: 'damage' },
        { id: 'm-bad-metric', heroName: 'B', metric: 'not-a-metric' },
        {
          id: 'm1',
          heroName: '雪御前',
          metric: 'damage',
          awake: 'invalid-awake',
          star: 6.5,
          level: 'bad',
          base: { ...blankPanel, attack: -1 },
          extra: { attack: -5 },
          setGroups: [{ direction: '暴击套', count: 4 }],
          constraints: [
            { metric: 'speed', min: 'NaN', max: 200 },
            { metric: 'crit', min: null, max: 1 },
          ],
          damageBonusOptions: { kyokotsuOrbs: 'bad' },
        },
        {
          id: 'm2',
          heroName: '不见岳',
          metric: 'defense',
          awake: 'none',
          constraints: 'not-array',
          sets: [],
          mainAttrs: {},
        },
      ],
    });
    expect(decoded).not.toBeNull();
    expect(decoded?.source).toBe('lineup-configurations');
    expect(decoded?.members).toHaveLength(2);
    expect(decoded?.members[0]).toMatchObject({
      star: 6,
      level: 40,
      awake: 'awake',
      base: undefined,
      extra: undefined,
      damageBonusOptions: undefined,
    });
    expect(decoded?.members[0]?.setGroups).toEqual([{ direction: '暴击套', count: 4 }]);
    expect(decoded?.members[0]?.constraints).toEqual([{ metric: 'crit', min: null, max: 1 }]);
    expect(decoded?.members[1]?.awake).toBe('none');
    expect(decoded?.members[1]?.constraints).toEqual([]);

    const manual = decodeLineupHandoff({
      version: 1,
      createdAt: '2026-12-01T00:00:00Z',
      lineupTitle: '手动',
      source: 'manual',
      mode: 'team',
      members: [{ id: 's1', heroName: '座敷童子', metric: 'speed', awake: 'unawakened' }],
    });
    expect(manual?.source).toBe('manual');
    expect(manual?.members[0]?.awake).toBe('unawakened');
  });

  it('calculationContext 覆盖全等级、未觉醒/无觉醒、未知套装、未知主属性、无下限非百分比限制与手动面板', () => {
    const baseOpts = {
      base: { ...blankPanel, attack: 3000, critDamage: 1.5 },
      extra: emptyBonus,
      metric: 'speed' as const,
      constraints: [
        { metric: 'attack' as const, min: null, max: 9000 },
        { metric: 'crit' as const, min: 1, max: null },
      ],
      sets: [{ id: '999999', count: 4 }],
      mainAttrs: { 2: ['unknownMainKey'] },
      maxLevel: false,
      sixStarOnly: false,
      unequippedOnly: false,
      limit: 1000,
    };
    const ctxNone = calculationContext({
      data: null,
      hero: { name: '', star: 6, level: 40, awake: 'none' },
      edited: true,
      options: baseOpts,
    });
    expect(ctxNone.heroLabel).toContain('手动面板');
    expect(ctxNone.heroLabel).toContain('无觉醒形态');
    expect(ctxNone.conditions.some((c) => c.includes('全部强化等级'))).toBe(true);
    expect(ctxNone.conditions.some((c) => c.includes('999999至少 4 件'))).toBe(true);
    expect(ctxNone.conditions.some((c) => c.includes('unknownMainKey'))).toBe(true);
    expect(ctxNone.conditions.some((c) => c.includes('不限 ≤ 攻击 ≤ 9000'))).toBe(true);
    expect(ctxNone.conditions.some((c) => c.includes('裸面板（手动调整）'))).toBe(true);

    const ctxUnaw = calculationContext({
      data: { name: '角色A', short_id: '1001' } as unknown as AccountSnapshot,
      hero: { name: '食灵', star: 5, level: 35, awake: 'unawakened' },
      edited: false,
      options: { ...baseOpts, maxLevel: true },
    });
    expect(ctxUnaw.heroLabel).toContain('未觉醒');
    expect(ctxUnaw.accountLabel).toContain('1001');
  });

  it('collectSnapshotOccupiedUids 覆盖空快照、按 presetIds 过滤、非 preset 跳过与空 souls 回退', () => {
    expect(collectSnapshotOccupiedUids(null)).toEqual([]);
    const snap = {
      team_presets: {
        teams: [
          {
            id: 't-keep',
            name: '保留队',
            loadouts: {
              h1: { source: 'preset', uids: ['u1'] },
              h2: { source: 'live', uids: ['u-live'] },
            },
          },
          {
            id: 't-skip',
            name: '跳过队',
            loadouts: {
              h3: { source: 'preset', uids: ['u-skip'] },
            },
          },
        ],
      },
      soul_plans: [{ index: 1, uids: ['u-plan'] }],
      souls: undefined,
    } as unknown as AccountSnapshot;
    const filtered = collectSnapshotOccupiedUids(snap, {
      presetIds: ['t-keep'],
      includeSoulPlans: true,
    });
    expect(filtered).toEqual(['u1', 'u-plan']);
  });
});

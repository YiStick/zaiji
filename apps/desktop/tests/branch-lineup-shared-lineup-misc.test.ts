/** @file 覆盖阵容练度核验、计算器交接、展示格式化、账号表字段格式化与式神汇总全分支。 */
import { describe, expect, it } from 'vitest';
import { format } from '../src/features/account-read/model/view-config';
import { summarizeHeroes } from '../src/features/characters/hero-summary';
import { evaluateAccountHealth } from '../src/features/lineup-configurations/model/lineup-account-check';
import { buildSoulCalculatorHandoff } from '../src/features/lineup-configurations/model/lineup-bridge-calculator';
import {
  createEmptyLineupDocument,
  createEmptyShikigamiSlot,
} from '../src/features/lineup-configurations/model/lineup-constants';
import type { TwoPieceEffectCode } from '../src/features/lineup-configurations/model/lineup-types';
import {
  formatAiSkillLabel,
  formatMain246,
  formatSoulComboLabel,
  matchesRarityTab,
  resolveHeroDisplay,
  resolveHunlingDisplay,
  resolveRoleDisplay,
  resolveSoulDisplay,
} from '../src/features/lineup-configurations/utils/lineup-display';
import type { AccountSnapshot, DataRow } from '../src/shared/types/account-types';
import type { CharacterCatalogEntry, CharacterRecord } from '../src/shared/types/character-types';

describe('账号表格式、式神汇总、阵容练度、交接与展示格式化全分支', () => {
  it('view-config format 覆盖素材/未知技能/空技能/数值/觉醒/锁定与非基本类型回退', () => {
    expect(format('skills', [], { rarity: '素材', count: 1 } as DataRow)).toBe('无技能');
    expect(
      format('skills', [], { count: 0, referenceSkills: ['普攻', '大招'] } as DataRow),
    ).toContain('资料名称');
    expect(format('skills', [], { count: 0 } as DataRow)).toBe('资料缺失');
    expect(format('skills', [], { count: 1 } as DataRow)).toBe('无技能记录');
    expect(format('skills', 'bad', { count: 1 } as DataRow)).toBe('未识别');
    expect(
      format('skills', [{ skill_id: 999999, level: 5 }], { heroId: 999, count: 1 } as DataRow),
    ).toBe('未知技能（ID 999999）：5级');
    expect(format('amount', 12345, {} as DataRow)).toBe('12,345');
    expect(format('awake', 1, {} as DataRow)).toBe('已觉醒');
    expect(format('awake', 0, {} as DataRow)).toBe('未觉醒');
    expect(format('awake', null, {} as DataRow)).toBe('—');
    expect(format('lock', true, {} as DataRow)).toBe('已锁定');
    expect(format('lock', false, {} as DataRow)).toBe('未锁定');
    expect(format('lock', null, {} as DataRow)).toBe('—');
    expect(format('name', null, {} as DataRow)).toBe('—');
    expect(format('name', { toString: () => '自定义对象' }, {} as DataRow)).toBe('自定义对象');
  });

  it('summarizeHeroes 覆盖缺失技能/非法等级/多只排序平手与未知式神回退', () => {
    const heroes: CharacterRecord[] = [
      { heroId: 901, level: 20, star: 4 },
      {
        heroId: 901,
        level: 30,
        star: 5,
        skills: [{ skill_id: 1, level: 'bad' as unknown as number }],
      },
      { heroId: 901, level: 30, star: 6, skills: [{ skill_id: 1, level: 0 }] },
      { heroId: 902, name: '自定义名', level: 10, star: 2 },
      { heroId: 903, level: 1, star: 2 },
    ];
    const catalog: Record<string, CharacterCatalogEntry> = {
      '901': { name: '测试式神', rarity: 'SSR', releaseDate: '2025-01-01' },
      '904': { name: '未持有', rarity: 'UNKNOWN' },
    };
    const rows = summarizeHeroes(heroes, catalog);
    expect(rows.find((r) => String(r.heroId) === '901')?.star).toBe(6);
    expect(rows.find((r) => String(r.heroId) === '902')?.canonicalName).toBe('自定义名');
    expect(rows.find((r) => String(r.heroId) === '903')?.canonicalName).toBe('未知式神（ID 903）');
    expect(rows.find((r) => String(r.heroId) === '904')?.collected).toBe('未收集');
  });

  it('evaluateAccountHealth 覆盖多实例比较、id/skill_id 匹配、空技能、无星级与缺契灵分支', () => {
    const doc = createEmptyLineupDocument('chk', '练度');
    const variant = {
      ...doc.variants[0],
      onmyoji: { ...doc.variants[0].onmyoji, hunlingId: 999 },
      slots: [
        { ...createEmptyShikigamiSlot(1), heroId: 99901, star: 6, skills: [1, 5, 5] },
        { ...createEmptyShikigamiSlot(2), heroId: 99902, star: 6, skills: [5, 5, 5] },
        { ...createEmptyShikigamiSlot(3), heroId: 99903, star: 5, skills: [1, 1] },
        createEmptyShikigamiSlot(4),
        createEmptyShikigamiSlot(5),
      ],
    };
    const snap: AccountSnapshot = {
      heroes: [
        {
          heroId: 99901,
          star: 6,
          level: 40,
          selectedSkillIds: [11, 12],
          skills: [
            { id: 11, level: 5 },
            { skill_id: 12, level: 0 },
          ],
        },
        { heroId: 99901, star: 6, level: 40, skills: [] },
        { heroId: 99901, star: 6, level: 35, skills: [{ id: 11, level: 5 }] },
        { heroId: 99902, level: 40, skills: [] },
        { heroId: 99903, star: 5, level: 35, skills: [{ id: 1, level: 1 }] },
      ],
      hunlings: [],
    } as unknown as AccountSnapshot;
    const summary = evaluateAccountHealth(variant, snap);
    expect(summary.bySlotId['slot-1'].status).toBe('warning');
    expect(summary.bySlotId['slot-2'].detail).toContain('?星 · 技能 已持有');
    expect(summary.bySlotId['slot-3'].status).toBe('ready');
    expect(summary.issues.some((i) => i.code === 'ACCOUNT_HUNLING_MISSING')).toBe(true);
  });

  it('buildSoulCalculatorHandoff 与 lineup-display 覆盖未知实体、单槽、2+2+2、空档位与联动页签', () => {
    const doc = createEmptyLineupDocument('calc', '交接');
    expect(() => buildSoulCalculatorHandoff({ ...doc, variants: [] })).toThrow('缺少有效档位');
    const customSlot = {
      ...createEmptyShikigamiSlot(1),
      heroId: 99999,
      awake: false,
      soul: {
        ...createEmptyShikigamiSlot(1).soul,
        enabled: true,
        pattern: '4+effect' as const,
        mainSetId: null,
        twoPieceEffect: 99 as unknown as TwoPieceEffectCode,
        damageBonusMode: 'with-set-bonus' as const,
        kyokotsuOrbs: undefined,
        unequippedOnly: undefined,
        excludeOccupied: undefined,
      },
    };
    const slot2 = {
      ...createEmptyShikigamiSlot(2),
      heroId: 591,
      soul: {
        ...createEmptyShikigamiSlot(2).soul,
        enabled: true,
        pattern: '2+2+2' as const,
        mainSetId: null,
        subSetId: null,
        thirdSetId: null,
      },
    };
    const richDoc = {
      ...doc,
      variants: [{ ...doc.variants[0], slots: [customSlot, slot2] }],
    };
    const single = buildSoulCalculatorHandoff(richDoc, 'missing', 'slot-1');
    expect(single.mode).toBe('single');
    expect(single.relations).toEqual([]);
    expect(single.members[0].heroName).toBe('式神 #99999');
    expect(single.members[0].awake).toBe('unawakened');
    expect(single.members[0].damageBonusOptions?.kyokotsuOrbs).toBe(8);
    const team = buildSoulCalculatorHandoff(richDoc);
    expect(team.members).toHaveLength(2);

    expect(resolveHeroDisplay(99999)).toEqual({
      name: '式神 #99999',
      rarity: '?',
      avatar: '/assets/shikigami/99999.png',
    });
    expect(resolveRoleDisplay(15).groupLabel).toBe('英杰');
    expect(resolveSoulDisplay('999999').name).toBe('御魂 999999');
    expect(resolveHunlingDisplay(9999).name).toBe('契灵 #9999');
    expect(formatAiSkillLabel(88)).toBe('锁#88');
    expect(formatAiSkillLabel('bad' as unknown as 'auto')).toBe('妖术');
    expect(formatSoulComboLabel({ ...customSlot.soul, pattern: 'boss2', subSetId: null })).toBe(
      '首领2 + 散件',
    );
    expect(formatSoulComboLabel(slot2.soul)).toBe('2+2+2 待选');
    expect(formatMain246({ ...customSlot.soul, main2: [], main4: [], main6: [] })).toBe(
      '任意 / 任意 / 任意',
    );
    expect(matchesRarityTab('299', 'SSR', '联动')).toBeTypeOf('boolean');
    expect(matchesRarityTab('1', null, 'SSR')).toBe(false);
  });
});

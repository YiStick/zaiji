/** @file 验证阵容配置御魂推导、账号练度体检及账号预设转阵容文档的边界分支。 */
import { describe, expect, it } from 'vitest';
import { evaluateAccountHealth } from '../src/features/lineup-configurations/model/lineup-account-check';
import { convertPresetToLineupDocument } from '../src/features/lineup-configurations/model/lineup-bridge-preset';
import { deriveSoulRequirementFromEquipped } from '../src/features/lineup-configurations/model/lineup-bridge-soul';
import {
  createDefaultOnmyojiSlot,
  createEmptyShikigamiSlot,
} from '../src/features/lineup-configurations/model/lineup-constants';

describe('lineup-bridge-soul、account-check 与 preset 转换边界', () => {
  it('覆盖空御魂、2+2+2、首领2与参考面板约束推导', () => {
    expect(deriveSoulRequirementFromEquipped([], null).pattern).toBe('none');

    /** 2+2+2 三套两件套推导与参考面板暴击/速度区间推导。 */
    const twoTwoTwo = deriveSoulRequirementFromEquipped(
      [
        { uid: '1', suitId: 300002, equipId: 1001, baseAttrs: { speedAdditionVal: 57 } },
        { uid: '2', suitId: 300002, equipId: 1002 },
        { uid: '3', suitId: 300003, equipId: 1003 },
        { uid: '4', suitId: 300003, equipId: 1004 },
        { uid: '5', suitId: 300004, equipId: 1005 },
        { uid: '6', suitId: 300004, equipId: 1006, baseAttrs: { critRateAdditionVal: 0.9 } },
      ],
      { heroId: 330, star: 6, level: 40 },
    );
    expect(twoTwoTwo.pattern).toBe('2+2+2');
    expect(twoTwoTwo.thirdSetId).toBe('300004');

    /** 仅首领两件套触发 boss2 模式。 */
    const bossTwo = deriveSoulRequirementFromEquipped(
      [
        { uid: 'b1', suitId: 300050, name: '荒骷髅', equipId: 1002 },
        { uid: 'b2', suitId: 300050, name: '荒骷髅', equipId: 1004 },
      ],
      null,
    );
    expect(bossTwo.pattern).toBe('boss2');
    expect(bossTwo.subSetId).toBe('300050');
  });

  it('覆盖账号练度体检的未读号、缺式神、星级/技能不足、达标及缺契灵', () => {
    const slotMissing = { ...createEmptyShikigamiSlot(1), heroId: 999999, substitutes: [330] };
    const slotWeak = {
      ...createEmptyShikigamiSlot(2),
      heroId: 330,
      star: 6,
      skills: [5, 5, 5] as const,
    };
    const slotReady = {
      ...createEmptyShikigamiSlot(3),
      heroId: 219,
      star: 6,
      skills: [1, 1, 1] as const,
    };
    const variant = {
      id: 'v1',
      name: '一档',
      tag: '',
      officialLongCode: '',
      officialShortCode: '',
      preferredCopyTrack: 'long' as const,
      onmyoji: { ...createDefaultOnmyojiSlot(), hunlingId: 9999 },
      slots: [
        slotMissing,
        slotWeak,
        slotReady,
        createEmptyShikigamiSlot(4),
        createEmptyShikigamiSlot(5),
      ],
      relations: [],
      flowSteps: [],
      taPreservedMeta: null,
    };

    expect(evaluateAccountHealth(variant, null).linked).toBe(false);

    const summary = evaluateAccountHealth(variant, {
      name: '晴明',
      heroes: [
        {
          heroId: 330,
          star: 5,
          level: 35,
          selectedSkillIds: [1, 2, 3],
          skills: [
            { skill_id: 1, level: 5 },
            { skill_id: 2, level: 2 },
            { skill_id: 3, level: 1 },
          ],
        },
        { heroId: 219, star: 6, level: 40, skills: [{ id: 1, level: 5 }] },
      ],
      hunlings: [],
    });
    expect(summary.linked).toBe(true);
    expect(summary.bySlotId[slotMissing.id].status).toBe('missing');
    expect(summary.bySlotId[slotWeak.id].status).toBe('warning');
    expect(summary.bySlotId[slotReady.id].status).toBe('ready');
    expect(summary.issues.some((i) => i.code === 'ACCOUNT_HUNLING_MISSING')).toBe(true);

    /** 预设转阵容文档覆盖行动锁映射与御魂/契灵回填。 */
    const doc = convertPresetToLineupDocument(
      {
        id: 'tp1',
        name: '魂土预设',
        onmyojiUid: 'onm-1',
        onmyojiAiSkill: 2,
        hunlingUid: 'hl-1',
        heroUids: ['h-1', null, null, null, null],
        heroAiSkills: [3, 4, 99],
        loadouts: { 'h-1': { source: 'preset', uids: ['s-1'] } },
      },
      {
        name: '晴明',
        heroes: [
          {
            heroUid: 'onm-1',
            heroId: 10,
            selectedSkillIds: [101],
            skills: [{ skill_id: 101, level: 5 }],
          },
          { heroUid: 'h-1', heroId: 330, star: 6, level: 40, skills: [{ id: 1, level: 5 }] },
        ],
        souls: [{ uid: 's-1', suitId: 300002, equipId: 1001 }],
        hunlings: [{ uid: 'hl-1', id: 1, shiny: true, marks: [1, 0] }],
      },
      '魂土分组',
    );
    expect(doc.variants[0].onmyoji.aiSkill).toBe('s2');
    expect(doc.variants[0].onmyoji.hunlingShiny).toBe(true);
    expect(doc.variants[0].slots[0].aiSkill).toBe('s3');
  });
});

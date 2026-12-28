/** @file 补齐阵容摘要、御魂桥接、推荐桥接与式神实例挑选的边缘分支覆盖。 */
import { describe, expect, it } from 'vitest';
import { convertRecommendationToLineupDocument } from '../src/features/lineup-configurations/model/lineup-bridge';
import { deriveSoulRequirementFromEquipped } from '../src/features/lineup-configurations/model/lineup-bridge-soul';
import { createEmptyShikigamiSlot } from '../src/features/lineup-configurations/model/lineup-constants';
import {
  extractHeroSkillLevels,
  pickBestHeroInstance,
} from '../src/features/lineup-configurations/model/lineup-hero-match';
import type {
  SlotSoulRequirement,
  StatBound,
} from '../src/features/lineup-configurations/model/lineup-types';
import {
  formatCompactBound,
  formatSlotMetricName,
  formatSlotSkillLevels,
  formatSlotSpeedText,
} from '../src/features/lineup-configurations/utils/lineup-slot-summary';
import type { SoulRecord } from '../src/shared/types/account-types';
import type { CharacterRecord } from '../src/shared/types/character-types';

/** 构造御魂记录样本。@param suitId 套装编号。@param extra 覆盖字段。@returns 御魂记录。 */
function makeSoul(suitId: number, extra: Partial<SoulRecord> = {}): SoulRecord {
  return {
    uid: `s-${suitId}-${Math.random().toString(36).slice(2, 6)}`,
    suitId,
    name: '破势',
    equipId: 2,
    baseAttrs: { attackAdditionRate: 0.55 },
    randomAttrs: {},
    ...extra,
  };
}

describe('b95 lineup-slot-summary 与 lineup-bridge-soul 分支', () => {
  it('覆盖空门槛、上界门槛、未知指标回退、空速度与空技能数组', () => {
    expect(formatCompactBound({ stat: 'crit', min: null, max: null })).toBeNull();
    expect(formatCompactBound({ stat: 'speed', min: null, max: 135 })).toBe('速度≤135');
    expect(
      formatCompactBound({
        stat: 'customMetric' as StatBound['stat'],
        min: 10,
        max: null,
      }),
    ).toBe('customMetric≥10');
    expect(
      formatSlotMetricName({
        ...createEmptyShikigamiSlot(1).soul,
        calculatorMetric: 'unknownKey' as SlotSoulRequirement['calculatorMetric'],
      }),
    ).toBe('伤害输出');
    const slot = createEmptyShikigamiSlot(1);
    expect(
      formatSlotSpeedText({
        ...slot,
        soul: { ...slot.soul, bounds: [{ stat: 'speed', min: null, max: null }] },
      }),
    ).toBe('不限速');
    expect(
      formatSlotSpeedText({
        ...slot,
        soul: { ...slot.soul, bounds: [{ stat: 'speed', min: null, max: 140 }] },
      }),
    ).toBe('?~140');
    expect(formatSlotSkillLevels([])).toBe('111');
  });

  it('覆盖 6 件同套、4 件无副套散件、未知套装名回退与无 suitId 跳过', () => {
    const hero = {
      heroUid: 'h1',
      heroId: 311,
      name: '鬼切',
      star: 6,
      level: 40,
    } as CharacterRecord;
    const sixSame = Array.from({ length: 6 }, (_, i) => makeSoul(300010, { uid: `p-${i}` }));
    const sixRes = deriveSoulRequirementFromEquipped(sixSame, hero);
    expect(sixRes.pattern).toBe('4+2');
    expect(sixRes.mainSetId).toBe('300010');
    expect(sixRes.subSetId).toBeNull();

    // 含无效 suitId 与未知首领名（走 soul.name 与 '' 回退）及无效果套装。
    const weirdSouls: SoulRecord[] = [
      makeSoul(0, { uid: 'zero', suitId: 0 }),
      makeSoul(999991, { uid: 'unk1', name: '荒骷髅' }),
      makeSoul(999991, { uid: 'unk2', name: '荒骷髅' }),
      makeSoul(999992, { uid: 'unk3', name: undefined }),
      makeSoul(999992, { uid: 'unk4', name: undefined }),
    ];
    const bossRes = deriveSoulRequirementFromEquipped(weirdSouls, hero);
    expect(bossRes.pattern).toBe('boss2');
    expect(bossRes.subSetId).toBe('999991');
  });
});

describe('b95 lineup-bridge 与 lineup-hero-match 分支', () => {
  it('覆盖推荐库转文档的缺省分类、0 难度、无作者、无备注与纯空短码分支', () => {
    const doc = convertRecommendationToLineupDocument({
      id: 'r1',
      title: '测试阵容',
      categoryId: 'unknown-cat',
      difficulty: 0,
      schemeCode: '   ',
      composition: '不存在式神+不知火',
      notes: '',
      originalAuthor: null,
      curator: '测试整理',
    });
    expect(doc.category).toBe('custom');
    expect(doc.difficulty).toBe(3);
    expect(doc.author).toBe('整理：测试整理');
    expect(doc.summary).toContain('来源于内置推荐库');
    expect(doc.variants[0].preferredCopyTrack).toBe('long');

    const docNoAuthor = convertRecommendationToLineupDocument({
      id: 'r2',
      title: '无作者',
      categoryId: 'souls',
      difficulty: 9,
      schemeCode: 'plain-text-code',
      composition: '不知火',
      notes: '备注',
      originalAuthor: null,
      curator: null,
    });
    expect(docNoAuthor.author).toBe('阵容推荐库');
    expect(docNoAuthor.difficulty).toBe(6);
    expect(docNoAuthor.variants[0].preferredCopyTrack).toBe('short');
  });

  it('覆盖 pickBestHeroInstance 的星级、等级与技能和分支（含缺失 star/level/skills）', () => {
    const lowStar: CharacterRecord = { heroUid: 'a', heroId: 311, name: 'A' };
    const highStar: CharacterRecord = { heroUid: 'b', heroId: 311, name: 'B', star: 6 };
    const lowerStar: CharacterRecord = { heroUid: 'c', heroId: 311, name: 'C', star: 5, level: 35 };
    expect(pickBestHeroInstance([lowStar, highStar, lowerStar]).heroUid).toBe('b');

    const sameStar1: CharacterRecord = {
      heroUid: 'd',
      heroId: 311,
      name: 'D',
      star: 6,
      level: 40,
      skills: [{ id: 1, level: 1 }],
    };
    const sameStar2: CharacterRecord = {
      heroUid: 'e',
      heroId: 311,
      name: 'E',
      star: 6,
      level: 40,
      skills: [{ id: 1, level: 5 }],
    };
    const sameStar3: CharacterRecord = {
      heroUid: 'f',
      heroId: 311,
      name: 'F',
      star: 6,
      level: 40,
      skills: [{ id: 1, level: 3 }],
    };
    expect(pickBestHeroInstance([sameStar1, sameStar2, sameStar3]).heroUid).toBe('e');
    expect(extractHeroSkillLevels(lowStar)).toBeNull();
  });
});

/**
 * @file 验证式神推荐的真实阵容聚合统计、梯队划分、技能养成配置完整性与合成边界。
 */
import { describe, expect, it } from 'vitest';
import type { LineupRecommendation } from '../src/features/lineup-recommendations/catalog';
import { ALL_SKILL_PROFILES } from '../src/features/shikigami-recommendations/data/skill-profiles';
import {
  buildShikigamiOverview,
  buildShikigamiRecommendations,
} from '../src/features/shikigami-recommendations/model/recommendation-stats';

/** 构造一条用于边界用例的合成推荐阵容。@param patch 覆盖字段。@returns 完整阵容对象。 */
function makeLineup(patch: Partial<LineupRecommendation>): LineupRecommendation {
  return {
    id: 'lineup-test-1',
    title: '测试阵容',
    categoryId: 'souls',
    difficulty: 3,
    schemeCode: '|TA|0123456789abcdef0123456789abcdef',
    composition: '不见岳+SP辉夜+天照',
    notes: '',
    originalAuthor: null,
    curator: null,
    ...patch,
  };
}

describe('式神推荐离线统计与技能配置完整性', () => {
  const items = buildShikigamiRecommendations();
  const overview = buildShikigamiOverview(items);
  const byName = new Map(items.map((item) => [item.name, item]));

  it('准确统计 143 套目录中的 130 套已标注阵容、13 套未标注阵容与 80 位唯一式神', () => {
    expect(overview.totalLineupCount).toBe(143);
    expect(overview.analyzedLineupCount).toBe(130);
    expect(overview.unannotatedLineupCount).toBe(13);
    expect(overview.totalShikigamiCount).toBe(80);
    expect(overview.accountLinked).toBe(false);
    expect(overview.accountSummary).toBeNull();
    expect(
      overview.tierCounts.core +
        overview.tierCounts.high +
        overview.tierCounts.situational +
        overview.tierCounts.niche,
    ).toBe(80);
    expect(overview.tierCounts.core).toBe(13);
  });

  it('全部 80 位式神均拥有人工核验技能配置，已入库 79 位均解析到图鉴编号与真实上线日期', () => {
    const cataloged = items.filter((item) => !item.heroId.startsWith('name:'));
    expect(cataloged).toHaveLength(79);
    expect(items.every((item) => Object.hasOwn(ALL_SKILL_PROFILES, item.heroId))).toBe(true);
    expect(cataloged.every((item) => /^\d{4}-\d{2}-\d{2}$/.test(item.releaseDate ?? ''))).toBe(
      true,
    );
    expect(byName.get('久次良')?.skillRecommendation.targetPattern).toBe('115');
    const spHuo = byName.get('笼梦祸津神');
    expect(spHuo?.appearanceCount).toBe(6);
    expect(spHuo?.rarity).toBe('SP');
    expect(spHuo?.blackEggPriority).toBe('high');
    expect(spHuo?.skillRecommendation.estimatedBlackEggsMin).toBe(6);
    expect(spHuo?.skillRecommendation.estimatedBlackEggsTarget).toBe(8);
    expect(items.every((item) => item.ownership === null)).toBe(true);
    expect(items.every((item) => item.usageRate > 0 && item.usageRate <= 1)).toBe(true);
  });

  it('默认列表严格按梯队顺序排列，且同一梯队内按真实上线时间倒序排列', () => {
    const coreItems = items.filter((item) => item.tier === 'core');
    expect(coreItems[0]?.name).toBe('石长姬');
    expect(coreItems[1]?.name).toBe('思金神');
    expect(coreItems.at(-1)?.name).toBe('食灵');
    for (let index = 1; index < coreItems.length; index++) {
      expect((coreItems[index - 1].releaseDate ?? '') >= (coreItems[index].releaseDate ?? '')).toBe(
        true,
      );
    }
    const tiers = items.map((item) => item.tier);
    expect(tiers.lastIndexOf('core')).toBeLessThan(tiers.indexOf('high'));
    expect(tiers.lastIndexOf('high')).toBeLessThan(tiers.indexOf('situational'));
    expect(tiers.lastIndexOf('situational')).toBeLessThan(tiers.indexOf('niche'));
  });

  it('核心与高频式神的出场数、双号标记、联动标记与原稿卡技能要求准确无误', () => {
    const bujianyue = byName.get('不见岳');
    const yinpan = byName.get('因幡辉夜姬');
    const xueyuqian = byName.get('雪御前');
    const guitun = byName.get('鬼王酒吞童子');
    const linglu = byName.get('龙吟铃鹿御前');
    const tieshu = byName.get('铁鼠');
    const chuyin = byName.get('初音未来');

    expect(bujianyue?.appearanceCount).toBe(43);
    expect(bujianyue?.categoryCount).toBe(6);
    expect(bujianyue?.tier).toBe('core');
    expect(bujianyue?.skillRecommendation.minimumPattern).toBe('115');
    expect(bujianyue?.skillRecommendation.estimatedBlackEggsTarget).toBe(4);

    expect(
      xueyuqian?.lineups.find((lineup) => lineup.lineupId === 'lineup-2883a41c')?.memberAction,
    ).toBe('锁三技能');
    expect(
      byName.get('烬天玉藻前')?.lineups.some((lineup) => lineup.lineupId === 'lineup-2883a41c'),
    ).toBe(true);

    expect(yinpan?.appearanceCount).toBe(45);
    expect(yinpan?.coreAppearanceCount).toBe(44);
    expect(yinpan?.alternativeOnlyCount).toBe(1);

    expect(xueyuqian?.multiCopyLineupCount).toBe(2);
    expect(xueyuqian?.lineups.some((lineup) => lineup.copyCountInLineup === 2)).toBe(true);

    expect(guitun?.skillRecommendation.minimumPattern).toBe('111');
    expect(guitun?.skillRecommendation.estimatedBlackEggsMin).toBe(0);
    expect(
      guitun?.lineups.find((lineup) => lineup.lineupId === 'lineup-fb815af8')?.memberSkills,
    ).toBe('技能 1/1/1');

    expect(
      linglu?.lineups.find((lineup) => lineup.lineupId === 'lineup-7648d45e')?.memberSkills,
    ).toBe('技能 X/4/X');
    expect(
      linglu?.lineups.find((lineup) => lineup.lineupId === 'lineup-9c5edcc5')?.memberAction,
    ).toBe('普攻');

    expect(tieshu?.rarity).toBe('R');
    expect(tieshu?.blackEggPriority).toBe('none');
    expect(tieshu?.skillRecommendation.estimatedBlackEggsTarget).toBe(0);
    expect(tieshu?.skillRecommendation.targetPattern).toBe('151');

    expect(chuyin?.isCollaboration).toBe(true);
    expect(bujianyue?.isCollaboration).toBe(false);

    const shiling = byName.get('食灵');
    expect(shiling?.skillRecommendation.minimumPattern).toBe('141');
    expect(shiling?.skillRecommendation.targetPattern).toBe('155');
    expect(shiling?.skillRecommendation.estimatedBlackEggsMin).toBe(3);
    expect(shiling?.skillRecommendation.estimatedBlackEggsTarget).toBe(8);
    expect(shiling?.skillRecommendation.summary).toContain('111');

    expect(byName.get('卑弥呼')?.skillRecommendation.minimumPattern).toBe('141');
    expect(byName.get('龙吟铃鹿御前')?.skillRecommendation.minimumPattern).toBe('141');
    expect(byName.get('咲耶')?.skillRecommendation.minimumPattern).toBe('114');
    expect(byName.get('晨晖惠比寿')?.skillRecommendation.targetPattern).toBe('145');
    expect(byName.get('夏目&猫老师')?.skillRecommendation.targetPattern).toBe('115');
    expect(byName.get('不知火')?.skillRecommendation.targetPattern).toBe('115');
  });

  it('自定义阵容输入下能正确忽略任意槽位、空阵容并为未知式神提供保守兜底配置', () => {
    const customLineups = [
      makeLineup({
        id: 'c-1',
        composition: '未知测试式神+任意单位+任意2个增伤+未注明+丑女/铁鼠',
      }),
      makeLineup({ id: 'c-2', composition: '   ' }),
    ];
    const customItems = buildShikigamiRecommendations(null, customLineups);
    const customOverview = buildShikigamiOverview(customItems, null, customLineups);

    expect(customOverview.totalLineupCount).toBe(2);
    expect(customOverview.analyzedLineupCount).toBe(1);
    expect(customOverview.unannotatedLineupCount).toBe(1);
    expect(customItems.map((item) => item.name).sort()).toEqual([
      '丑时之女',
      '未知测试式神',
      '铁鼠',
    ]);

    const unknownHero = customItems.find((item) => item.name === '未知测试式神');
    expect(unknownHero?.heroId).toBe('name:未知测试式神');
    expect(unknownHero?.rarity).toBe('未知');
    expect(unknownHero?.skillRecommendation.minimumPattern).toBe('155');
    expect(customItems.find((item) => item.name === '丑时之女')?.alternativeOnlyCount).toBe(1);
  });
});

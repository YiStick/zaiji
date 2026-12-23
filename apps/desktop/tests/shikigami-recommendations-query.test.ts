/**
 * @file 验证式神推荐列表的关键词别名检索、多维度筛选组合与四种排序规则。
 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot } from '../src/shared/types/account-types';
import { filterAndSortShikigamiRecommendations } from '../src/features/shikigami-recommendations/model/recommendation-query';
import { buildShikigamiRecommendations } from '../src/features/shikigami-recommendations/model/recommendation-stats';
import { DEFAULT_SHIKIGAMI_FILTERS } from '../src/features/shikigami-recommendations/model/recommendation-types';

/** 构造用于筛选测试的精简账号快照。 */
const querySnapshot: AccountSnapshot = {
  heroes: [
    {
      heroId: 379,
      star: 6,
      level: 40,
      skills: [
        { skill_id: 3791, level: 1 },
        { skill_id: 3792, level: 1 },
        { skill_id: 3793, level: 5 },
      ],
    },
    {
      heroId: 372,
      star: 6,
      level: 40,
      skills: [
        { skill_id: 3721, level: 1 },
        { skill_id: 3722, level: 5 },
        { skill_id: 3723, level: 1 },
      ],
    },
    {
      heroId: 583,
      star: 5,
      level: 35,
      skills: [
        { skill_id: 5831, level: 1 },
        { skill_id: 5832, level: 2 },
        { skill_id: 5833, level: 2 },
      ],
    },
    { heroId: 557, star: 6, level: 40, skills: null },
  ],
};

describe('多维筛选与排序纯函数', () => {
  const unlinkedItems = buildShikigamiRecommendations();
  const linkedItems = buildShikigamiRecommendations(querySnapshot);

  it('支持按常用简称、定位标签、技能模板与阵容标题检索', () => {
    const byAlias = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      query: 'sp辉夜',
    });
    expect(byAlias.map((item) => item.name)).toEqual(['因幡辉夜姬']);

    const byLineupTitle = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      query: '月魔兔 14S',
    });
    expect(byLineupTitle.some((item) => item.name === '鬼王酒吞童子')).toBe(true);
  });

  it('支持按梯队、副本场景、稀有度及账号练度状态组合过滤', () => {
    const corePactsSp = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      tier: 'core',
      category: 'pacts',
      rarity: 'SP',
    });
    expect(corePactsSp.every((item) => item.tier === 'core' && item.rarity === 'SP')).toBe(true);
    expect(corePactsSp.some((item) => item.name === '因幡辉夜姬')).toBe(true);

    const needsWork = filterAndSortShikigamiRecommendations(linkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      ownership: 'needs-work',
    });
    expect(needsWork.map((item) => item.heroId).sort()).toEqual(['372', '557', '583']);

    const needsSkill = filterAndSortShikigamiRecommendations(linkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      ownership: 'needs-skill',
    });
    expect(needsSkill.map((item) => item.heroId).sort()).toEqual(['372', '583']);

    const ready = filterAndSortShikigamiRecommendations(linkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      ownership: 'ready',
    });
    expect(ready.map((item) => item.heroId)).toEqual(['379']);

    const unlinkedReady = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      ownership: 'ready',
    });
    expect(unlinkedReady).toEqual([]);
  });

  it('支持默认梯队同级时间倒序、出场次数、覆盖场景数与低黑蛋门槛稳定排序且不修改原数组', () => {
    const snapshotBefore = unlinkedItems.map((item) => item.heroId);

    const byDefaultCore = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      tier: 'core',
      sortBy: 'priority',
    });
    expect(byDefaultCore[0]?.name).toBe('石长姬');
    expect(byDefaultCore.at(-1)?.name).toBe('食灵');

    /** 2020-06-03 蝎女(id=350) 晚于 2020-05-20 铃鹿御前(id=351) 上线，验证按真实上线日期而非编号倒序。 */
    const byDefaultNiche = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      tier: 'niche',
      sortBy: 'priority',
    });
    const xienvIndex = byDefaultNiche.findIndex((item) => item.name === '蝎女');
    const lingluIndex = byDefaultNiche.findIndex((item) => item.name === '铃鹿御前');
    expect(xienvIndex).toBeGreaterThanOrEqual(0);
    expect(xienvIndex).toBeLessThan(lingluIndex);

    /** 同为 2016-09-09 上线的同梯队高频式神，按出场数降序（丑时之女优先于铁鼠），未入库新式神排在日期缺失位。 */
    const byDefaultHigh = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      tier: 'high',
      sortBy: 'priority',
    });
    const chouIdx = byDefaultHigh.findIndex((item) => item.name === '丑时之女');
    const tieIdx = byDefaultHigh.findIndex((item) => item.name === '铁鼠');
    expect(chouIdx).toBeGreaterThanOrEqual(0);
    expect(chouIdx).toBeLessThan(tieIdx);

    const byAppearances = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      sortBy: 'appearances',
    });
    expect(byAppearances[0]?.name).toBe('因幡辉夜姬');

    const byCategories = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      sortBy: 'categories',
    });
    expect(byCategories[0]?.categoryCount).toBe(6);

    const byLowEgg = filterAndSortShikigamiRecommendations(unlinkedItems, {
      ...DEFAULT_SHIKIGAMI_FILTERS,
      sortBy: 'low-black-egg',
    });
    expect(byLowEgg[0]?.skillRecommendation.estimatedBlackEggsMin).toBe(0);
    expect(byLowEgg[0]?.skillRecommendation.estimatedBlackEggsTarget).toBe(0);
    expect(unlinkedItems.map((item) => item.heroId)).toEqual(snapshotBefore);
  });
});

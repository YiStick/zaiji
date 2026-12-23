/** @file 验证博主推荐按赛道与场景标签筛选时，主攻优先、兼顾放后及各排序模式平手规则。 */
import { describe, expect, it } from 'vitest';
import { ALL_CREATORS } from '../src/features/creator-recommendations/model/creator-catalog';
import {
  DEFAULT_CREATOR_FILTERS,
  countVerifiedPlatforms,
  filterCreators,
} from '../src/features/creator-recommendations/model/creator-filter';
import {
  getSceneTagRank,
  resolvePreferredCategory,
} from '../src/features/creator-recommendations/model/creator-sort';
import type { CreatorCategory } from '../src/features/creator-recommendations/model/creator-types';

/** 提取指定主攻赛道在总表中的原始顺序 ID 列表。@param category 目标赛道。@returns 原始 ID 顺序。 */
function primaryIdsInCatalog(category: CreatorCategory): string[] {
  return ALL_CREATORS.filter((item) => item.primaryCategory === category).map((item) => item.id);
}

/** 提取仅兼顾目标赛道在总表中的原始顺序 ID 列表。@param category 目标赛道。@returns 原始 ID 顺序。 */
function secondaryIdsInCatalog(category: CreatorCategory): string[] {
  return ALL_CREATORS.filter(
    (item) => item.primaryCategory !== category && item.secondaryCategories?.includes(category),
  ).map((item) => item.id);
}

describe('博主推荐标签筛选主攻优先排序', () => {
  it('选中任一具体赛道且默认排序时，主攻博主全部排在前面，兼顾博主放后面且组内顺序不变', () => {
    for (const category of ['pve', 'pvp', 'guild'] as const) {
      /** list 为当前赛道默认推荐排序结果，应严格分为主攻前半段与兼顾后半段。 */
      const list = filterCreators(ALL_CREATORS, { ...DEFAULT_CREATOR_FILTERS, category });
      const expectedPrimary = primaryIdsInCatalog(category);
      const expectedSecondary = secondaryIdsInCatalog(category);
      expect(list.map((item) => item.id)).toEqual([...expectedPrimary, ...expectedSecondary]);
    }

    /** 专项核验道馆赛道首位为主攻道馆的流沙河底，兼顾道馆的 PVE/PVP 博主全部排在 10 位主攻之后。 */
    const guildList = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      category: 'guild',
    });
    expect(guildList[0]?.id).toBe('liushahedi');
    expect(guildList.slice(0, 10).every((item) => item.primaryCategory === 'guild')).toBe(true);
    expect(guildList.slice(10).every((item) => item.primaryCategory !== 'guild')).toBe(true);

    /** 叠加平台筛选时依然保持主攻优先、兼顾放后。 */
    const guildWeibo = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      category: 'guild',
      platform: 'weibo',
    });
    const firstNonGuildWeibo = guildWeibo.findIndex((item) => item.primaryCategory !== 'guild');
    if (firstNonGuildWeibo >= 0) {
      expect(guildWeibo.slice(firstNonGuildWeibo).every((i) => i.primaryCategory !== 'guild')).toBe(
        true,
      );
    }

    /** 未筛选赛道与场景时，全部列表严格维持总表默认推荐顺序。 */
    const allDefault = filterCreators(ALL_CREATORS, DEFAULT_CREATOR_FILTERS);
    expect(allDefault.map((item) => item.id)).toEqual(ALL_CREATORS.map((item) => item.id));
  });

  it('在全部赛道下选择明确归属单赛道的场景热词时，主攻对应赛道且直接带标签者优先', () => {
    /** 选择道馆热词时，10 位主攻道馆博主应全部排在兼顾道馆的 PVE/PVP 博主之前。 */
    const guildScene = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      scene: '道馆',
    });
    expect(guildScene[0]?.id).toBe('liushahedi');
    const firstNonGuildIdx = guildScene.findIndex((item) => item.primaryCategory !== 'guild');
    expect(firstNonGuildIdx).toBe(10);
    expect(guildScene.slice(0, firstNonGuildIdx).every((i) => i.primaryCategory === 'guild')).toBe(
      true,
    );

    /** 选择狭间暗域热词时，主攻道馆博主排在兼顾博主之前。 */
    const xiajianScene = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      scene: '狭间暗域',
    });
    expect(xiajianScene.slice(0, 2).every((item) => item.primaryCategory === 'guild')).toBe(true);
    expect(xiajianScene.slice(2).every((item) => item.primaryCategory !== 'guild')).toBe(true);

    /** 选择超鬼王热词时，主攻 PVE 且标签直命中者优先于正文提及者，再优先于兼顾 PVE 的斗技博主。 */
    const cgwScene = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      scene: '超鬼王',
    });
    const wenwenIdx = cgwScene.findIndex((item) => item.id === 'yys-wenwen');
    const firstPvpIdx = cgwScene.findIndex((item) => item.primaryCategory === 'pvp');
    expect(wenwenIdx).toBeGreaterThan(0);
    expect(firstPvpIdx).toBeGreaterThan(wenwenIdx);
    expect(cgwScene.slice(0, wenwenIdx).every((i) => getSceneTagRank(i, '超鬼王') === 0)).toBe(
      true,
    );
    expect(getSceneTagRank(cgwScene[wenwenIdx]!, '超鬼王')).toBe(2);
  });

  it('未映射主赛道的自定义场景词按精确标签、复合标签、正文提及分级，且不影响原顺序', () => {
    expect(resolvePreferredCategory('pvp', '道馆')).toBe('pvp');
    expect(resolvePreferredCategory('all', '')).toBeNull();
    expect(resolvePreferredCategory('all', '未知跨赛道热词')).toBeNull();
    expect(getSceneTagRank(ALL_CREATORS[0]!, '')).toBe(0);

    /** 筛选「顺位」时，包含顺位复合标签的博主排在仅简介提及顺位的博主之前。 */
    const customScene = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      scene: '顺位',
    });
    const ranks = customScene.map((item) => getSceneTagRank(item, '顺位'));
    expect(ranks).toEqual([...ranks].sort((a, b) => a - b));
    expect(ranks.includes(1)).toBe(true);
  });

  it('已收藏优先与已核实直链优先在同级平手时同样遵循主攻优先于兼顾', () => {
    /** 收藏 1 位兼顾道馆的 PVE 博主与 1 位主攻道馆博主，主攻博主应排在收藏组首位。 */
    const favs = new Set(['shujiang', 'liushahedi']);
    const guildByFav = filterCreators(
      ALL_CREATORS,
      { ...DEFAULT_CREATOR_FILTERS, category: 'guild', sort: 'favorites-first' },
      favs,
    );
    expect(guildByFav.slice(0, 2).map((item) => item.id)).toEqual(['liushahedi', 'shujiang']);
    /** 非收藏组内同样主攻道馆全部在兼顾道馆之前。 */
    const nonFavs = guildByFav.slice(2);
    const firstSecondary = nonFavs.findIndex((item) => item.primaryCategory !== 'guild');
    expect(firstSecondary).toBe(9);
    expect(nonFavs.slice(firstSecondary).every((item) => item.primaryCategory !== 'guild')).toBe(
      true,
    );

    /** 已核实直链优先在直链数相同时，主攻道馆博主排在同直链数兼顾博主之前。 */
    const guildByLinks = filterCreators(ALL_CREATORS, {
      ...DEFAULT_CREATOR_FILTERS,
      category: 'guild',
      sort: 'verified-links',
    });
    for (let i = 1; i < guildByLinks.length; i += 1) {
      const prev = guildByLinks[i - 1]!;
      const curr = guildByLinks[i]!;
      const prevLinks = countVerifiedPlatforms(prev);
      const currLinks = countVerifiedPlatforms(curr);
      expect(prevLinks).toBeGreaterThanOrEqual(currLinks);
      if (prevLinks === currLinks && prev.primaryCategory !== 'guild') {
        expect(curr.primaryCategory).not.toBe('guild');
      }
    }
  });
});

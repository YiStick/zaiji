/** @file 核验式神总览模型：顶部图鉴统计、达摩计数、鬼武条件展示、已分解/未收录口径及上线倒序。 */
import { describe, expect, it } from 'vitest';
import { buildAccountLists } from '../src/features/account-read/model/account-lists';
import { buildHeroOverview } from '../src/features/account-read/model/hero-overview';
import { filterHeroSections } from '../src/features/account-read/model/hero-overview-helpers';
import type { AccountSnapshot } from '../src/shared/types/account-types';

describe('buildHeroOverview', () => {
  it('按图鉴口径独立统计联动与呱太，并按正式上线日期倒序排列持有式神', () => {
    const snapshot: AccountSnapshot = {
      signTotal: 1500,
      collected_hero_ids: [
        611, // UR 大天狗·高天铁羽 (2026-10-28)
        607, // SP 百羽凤凰火 (2026-09-09) — 已收录但未持有，应计入已分解
        602, // SP 天火命铃彦姬 (2026-05-27) — 已持有
        330, // SSR 不知火 — 已持有
        294, // 联动 奴良陆生 (SSR) — 已收录但未持有，应计入联动已分解而非 SSR
        200, // SR 桃花妖 — 已收录但未持有，不应出现在「已分解」中
        414, // 呱 大天狗呱 — 已持有，应进入「呱太」分组而非 N 卡
      ],
      heroes: [
        {
          heroId: 611,
          name: '大天狗·高天铁羽',
          level: 40,
          star: 6,
          skills: [
            { skill_id: 1, level: 1 },
            { skill_id: 2, level: 1 },
            { skill_id: 3, level: 1 },
          ],
        },
        {
          heroId: 599,
          name: '蚀月吸血姬',
          level: 40,
          star: 6,
          skills: [
            { skill_id: 1, level: 1 },
            { skill_id: 2, level: 1 },
            { skill_id: 3, level: 1 },
          ],
        },
        {
          heroId: 602,
          name: '天火命铃彦姬',
          level: 40,
          star: 6,
          skills: [
            { skill_id: 1, level: 5 },
            { skill_id: 2, level: 5 },
            { skill_id: 3, level: 5 },
          ],
        },
        { heroId: 330, name: '不知火', level: 40, star: 6, skills: [{ skill_id: 1, level: 5 }] },
        { heroId: 414, name: '大天狗呱', level: 1, star: 2, skills: [{ skill_id: 1, level: 1 }] },
        { heroId: 411, name: '御行达摩', level: 1, star: 2 },
        { heroId: 411, name: '御行达摩', level: 1, star: 2 },
        { heroId: 499, name: '鬼武达摩', level: 40, star: 6, guiwuSignDays: 120 },
        { heroId: 412, name: '奉为达摩', level: 1, star: 2 },
        { heroId: 413, name: '大吉达摩', level: 1, star: 2 },
        { heroId: 410, name: '招福达摩', level: 1, star: 2 },
      ],
    };
    const lists = buildAccountLists(snapshot);
    const model = buildHeroOverview(snapshot, lists.heroes);

    expect(model.rarityStats.map((s) => s.label)).toEqual([
      'UR',
      'SP',
      'SSR',
      '联动',
      'SR',
      'R卡',
      'N卡',
    ]);
    const ssrStat = model.rarityStats.find((s) => s.category === 'SSR');
    const collabStat = model.rarityStats.find((s) => s.category === '联动');
    const nStat = model.rarityStats.find((s) => s.category === 'N');
    expect(ssrStat?.collected).toBe(1);
    expect(collabStat?.collected).toBe(1);
    expect(nStat?.collected).toBe(0);

    // 签到 >= 1500 天应展示 5 项达摩（含鬼武达摩星级与本轮进度）
    expect(model.darumaStats.map((d) => d.label)).toEqual([
      '御行达摩',
      '鬼武达摩星级',
      '奉为达摩',
      '大吉达摩',
      '招福达摩',
    ]);
    expect(model.darumaStats[0]?.valueText).toBe('2');
    expect(model.darumaStats[1]).toMatchObject({
      valueText: '6★',
      detailText: '本轮 120/365天',
      available: true,
    });

    // 已分解仅覆盖 UR/SP/SSR/联动，不含 SR 桃花妖
    expect(model.decomposed.total).toBe(2);
    expect(model.decomposed.groups.map((g) => g.category)).toEqual(['SP', '联动']);
    expect(model.decomposed.groups[0]?.heroes.map((h) => h.name)).toEqual(['百羽凤凰火']);
    expect(model.decomposed.groups[1]?.heroes.map((h) => h.name)).toEqual(['奴良陆生']);

    // 图鉴未收录包含全部 8 个分类（含 SR/R/N/呱）
    expect(model.uncollected.groups.map((g) => g.category)).toContain('SR');
    expect(model.uncollected.groups.map((g) => g.category)).toContain('呱');

    // 下方分组不含素材达摩，包含独立「呱太」分组，SP 严格按上线日期倒序（602 在 599 之前）
    expect(model.sections.map((s) => s.category)).toEqual([
      'UR',
      'SP',
      'SSR',
      '联动',
      'SR',
      'R',
      'N',
      '呱',
    ]);
    const spSection = model.sections.find((s) => s.category === 'SP');
    expect(spSection?.items.map((i) => i.heroId)).toEqual(['602', '599']);
    expect(spSection?.items[0]?.skillsMaxed).toBe(true);
    expect(spSection?.items[1]?.skillsMaxed).toBe(false);
    const guaSection = model.sections.find((s) => s.category === '呱');
    expect(guaSection?.items.map((i) => i.heroId)).toEqual(['414']);

    // 筛选逻辑核验
    expect(filterHeroSections(model.sections, 'SP', '').map((s) => s.category)).toEqual(['SP']);
    expect(filterHeroSections(model.sections, null, '不知火')[0]?.items[0]?.heroId).toBe('330');
  });

  it('签到不足 1500 天隐藏鬼武达摩，图鉴未读取时不伪造已分解或未收录清单', () => {
    const snapshot: AccountSnapshot = {
      signTotal: 1499,
      collected_hero_ids: null,
      heroes: [{ heroId: 499, name: '鬼武达摩', star: 6, guiwuSignDays: 88 }],
    };
    const model = buildHeroOverview(snapshot, buildAccountLists(snapshot).heroes);
    expect(model.darumaStats.map((d) => d.label)).toEqual([
      '御行达摩',
      '奉为达摩',
      '大吉达摩',
      '招福达摩',
    ]);
    expect(model.collectionState).toBe('unread');
    expect(model.decomposed.total).toBe(0);
    expect(model.uncollected.total).toBe(0);
    expect(model.rarityStats.every((s) => s.collected === null)).toBe(true);
  });
});

/**
 * @file 验证式神推荐的账号快照练度对比、图鉴技能槽位排序、多实例挑选与缺口汇总。
 */
import { describe, expect, it } from 'vitest';
import type { AccountSnapshot } from '../src/shared/types/account-types';
import {
  buildShikigamiOverview,
  buildShikigamiRecommendations,
} from '../src/features/shikigami-recommendations/model/recommendation-stats';

/** 构造覆盖已达标、可用待满配、待培养、缺技能、乱序技能与多实例的账号快照。 */
function createAccountSnapshot(): AccountSnapshot {
  return {
    name: '测试阴阳师',
    collected_hero_ids: [379, 372, 556, 232, 369],
    heroes: [
      { heroId: 10, name: '晴明', level: 60, star: 6, skills: [] },
      { heroId: 900, name: '神龙', level: 40, star: 6, skills: [] },
      {
        heroId: 379,
        heroUid: 'u-bjy-1',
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
        heroUid: 'u-yp-1',
        star: 6,
        level: 40,
        skills: [
          { skill_id: 3721, level: 1 },
          { skill_id: 3722, level: 5 },
          { skill_id: 3723, level: 1 },
        ],
      },
      {
        heroId: 556,
        heroUid: 'u-tz-low',
        star: 5,
        level: 35,
        skills: [
          { skill_id: 5561, level: 1 },
          { skill_id: 5562, level: 1 },
          { skill_id: 5563, level: 1 },
        ],
      },
      {
        heroId: 556,
        heroUid: 'u-tz-max',
        star: 6,
        level: 40,
        skills: [
          { skill_id: 5561, level: 5 },
          { skill_id: 5562, level: 5 },
          { skill_id: 5563, level: 5 },
        ],
      },
      {
        heroId: 232,
        heroUid: 'u-ts-1',
        star: 5,
        level: 35,
        skills: [
          { skill_id: 2322, level: 1 },
          { skill_id: 2323, level: 5 },
          { skill_id: 2321, level: 1 },
        ],
      },
      {
        heroId: 583,
        heroUid: 'u-bmh-1',
        star: 5,
        level: 35,
        skills: [
          { skill_id: 5831, level: 1 },
          { skill_id: 5832, level: 2 },
          { skill_id: 5833, level: 2 },
        ],
      },
      { heroId: 557, heroUid: 'u-nm-1', star: 6, level: 40, skills: null },
    ],
  };
}

describe('账号快照练度对比与缺口计算', () => {
  it('未读取快照或快照缺少 heroes 数组时 ownership 严格为 null，空 heroes 数组严格标为 unowned', () => {
    const emptySnapshot: AccountSnapshot = { name: '无式神快照' };
    const items = buildShikigamiRecommendations(emptySnapshot);
    const overview = buildShikigamiOverview(items, emptySnapshot);
    expect(items.every((item) => item.ownership === null)).toBe(true);
    expect(overview.accountLinked).toBe(false);
    expect(overview.accountSummary).toBeNull();

    const zeroHeroSnapshot: AccountSnapshot = { name: '新号零库存', heroes: [] };
    const zeroItems = buildShikigamiRecommendations(zeroHeroSnapshot);
    const zeroOverview = buildShikigamiOverview(zeroItems, zeroHeroSnapshot);
    expect(zeroOverview.accountLinked).toBe(true);
    expect(zeroOverview.accountSummary?.ownedCount).toBe(0);
    expect(zeroOverview.accountSummary?.unownedCount).toBe(80);
    expect(
      zeroItems.every(
        (item) => item.ownership?.status === 'unowned' && item.ownership.ownedCount === 0,
      ),
    ).toBe(true);
  });

  it('正确计算达标状态、多实例挑选、图鉴技能排序、未知技能与历史收录标记', () => {
    const snapshot = createAccountSnapshot();
    const items = buildShikigamiRecommendations(snapshot);
    const byId = new Map(items.map((item) => [item.heroId, item]));
    const overview = buildShikigamiOverview(items, snapshot);

    const bjy = byId.get('379')?.ownership;
    expect(bjy?.status).toBe('ready');
    expect(bjy?.starGap).toBe(0);
    expect(bjy?.targetSkillGap).toBe(0);
    expect(bjy?.bestSkillText).toBe('1/1/5');

    const yp = byId.get('372')?.ownership;
    expect(yp?.status).toBe('usable');
    expect(yp?.minSkillGap).toBe(0);
    expect(yp?.targetSkillGap).toBe(4);
    expect(yp?.gapSummary).toContain('可用门槛');

    const tz = byId.get('556')?.ownership;
    expect(tz?.ownedCount).toBe(2);
    expect(tz?.status).toBe('ready');
    expect(tz?.instances[0]?.heroUid).toBe('u-tz-max');

    const tieshu = byId.get('232')?.ownership;
    expect(tieshu?.bestSkillLevels).toEqual([1, 5, 1]);
    expect(tieshu?.status).toBe('ready');

    const bmh = byId.get('583')?.ownership;
    expect(bmh?.status).toBe('needs-upgrade');
    expect(bmh?.starGap).toBe(1);
    expect(bmh?.minSkillGap).toBe(2);
    expect(bmh?.targetSkillGap).toBe(6);

    const nm = byId.get('557')?.ownership;
    expect(nm?.status).toBe('needs-upgrade');
    expect(nm?.bestSkillLevels).toBeNull();
    expect(nm?.minSkillGap).toBeNull();
    expect(nm?.targetSkillGap).toBeNull();
    expect(nm?.gapSummary).toContain('技能等级未读取');

    const shiling = byId.get('369')?.ownership;
    expect(shiling?.status).toBe('unowned');
    expect(shiling?.everCollected).toBe(true);
    expect(shiling?.gapSummary).toContain('历史图鉴曾收录');

    expect(byId.get('608')?.ownership?.everCollected).toBe(false);
    expect(overview.accountLinked).toBe(true);
    expect(overview.accountSummary).toEqual({
      ownedCount: 6,
      readyCount: 3,
      usableCount: 1,
      needsUpgradeCount: 2,
      unownedCount: 74,
      coreOwnedCount: 5,
      coreReadyCount: 2,
      coreTotalCount: 13,
    });
  });

  it('旧快照缺少 collected_hero_ids 或星级非法时保持 null 而非伪造默认值', () => {
    const legacySnapshot: AccountSnapshot = {
      heroes: [{ heroId: 379, star: null, level: null, skills: [{ skill_id: 3791, level: 0 }] }],
    };
    const items = buildShikigamiRecommendations(legacySnapshot);
    const bjy = items.find((item) => item.heroId === '379')?.ownership;
    const unowned = items.find((item) => item.heroId === '372')?.ownership;
    expect(bjy?.status).toBe('needs-upgrade');
    expect(bjy?.starGap).toBeNull();
    expect(bjy?.minSkillGap).toBeNull();
    expect(bjy?.everCollected).toBeNull();
    expect(unowned?.everCollected).toBeNull();
  });
});

/** @file 验证真实阵容资料完整性、搜索别名以及未知和备选成员的展示边界。 */
import { expect, it } from 'vitest';
import { lineupRecommendations } from '../src/features/lineup-recommendations/model/recommendation-catalog';
import { filterRecommendations } from '../src/features/lineup-recommendations/model/recommendation-filter';
import { resolveRecommendationHero } from '../src/features/lineup-recommendations/model/recommendation-hero';
import { recommendationMembers } from '../src/features/lineup-recommendations/model/recommendation-members';
import type { LineupRecommendation } from '../src/features/lineup-recommendations/model/recommendation-types';

/** 首条真实资料供成员边界用例构建不同的原稿表达。 */
const first = lineupRecommendations[0];

/** 仅改变成员原文并使用合成编号，验证纯成员串展开规则不受具体配装覆盖。@param composition 测试表达。@returns 完整资料。 */
function entryWith(composition: string): LineupRecommendation {
  return { ...first, id: 'lineup-synthetic-boundary', composition };
}

it('保留六个工作表的全部记录、同名方案及真实阵容码', () => {
  expect(lineupRecommendations).toHaveLength(143);
  expect(new Set(lineupRecommendations.map((entry) => entry.id)).size).toBe(143);
  expect(lineupRecommendations.filter((entry) => entry.title === '魂十 9S')).toHaveLength(2);
  expect(first.schemeCode).toBe('|TA|f2d5aa826bb22b8eafff978e04119c91');
  expect(
    Object.fromEntries(
      ['souls', 'pacts', 'daily', 'weekly', 'guild-casual', 'guild-ranked'].map((category) => [
        category,
        lineupRecommendations.filter((entry) => entry.categoryId === category).length,
      ]),
    ),
  ).toEqual({
    souls: 37,
    pacts: 29,
    daily: 15,
    weekly: 19,
    'guild-casual': 17,
    'guild-ranked': 26,
  });
  expect(
    lineupRecommendations.every((entry) => /^\|TA\|[a-f0-9]{32}$/.test(entry.schemeCode)),
  ).toBe(true);
  expect(
    lineupRecommendations.find((entry) => entry.title === '月魔兔 14S 卡技能')?.schemeCode,
  ).toBe('|TA|24ff74b9df465b2381808f71e69defad');
  expect(lineupRecommendations.find((entry) => entry.id === 'lineup-2883a41c')?.schemeCode).toBe(
    '|TA|f1d1551703fdcb5d107bba2c634972d7',
  );
  expect(lineupRecommendations.find((entry) => entry.id === 'lineup-daoguan-01')?.authorUrl).toBe(
    'https://www.bilibili.com/video/BV15Y1izxEg7/',
  );
});

it('原稿简称只映射已知图鉴，规范名称也可搜索，多个关键词同时匹配', () => {
  expect(resolveRecommendationHero('SP紧那罗').name).toBe('瑶音紧那罗');
  expect(resolveRecommendationHero('不存在的式神')).toEqual({ name: '不存在的式神', avatar: null });
  expect(
    filterRecommendations(lineupRecommendations, {
      category: 'souls',
      difficulty: 3,
      query: '魂十 瑶音紧那罗',
    }).map((entry) => entry.id),
  ).toContain(first.id);
  expect(
    filterRecommendations(lineupRecommendations, {
      category: 'daily',
      difficulty: 6,
      query: '魂十',
    }),
  ).toEqual([]);
});

it('任意剩余位置与明确数量展开，未知位置和数量范围保持未知', () => {
  expect(recommendationMembers(first).map((member) => member.name)).toEqual([
    '源赖光',
    '石长姬',
    '瑶音紧那罗',
    '食灵',
    '任意式神',
    '任意式神',
  ]);
  expect(recommendationMembers(entryWith('石长姬+任意4个无先机增伤'))).toHaveLength(6);
  expect(recommendationMembers(entryWith('石长姬+任意1-2个增伤'))[2].name).toBe('任意1-2个增伤');
  expect(recommendationMembers(entryWith('石长姬'))[2].role).toBe('unknown');
  expect(recommendationMembers(entryWith(''))).toEqual([]);
});

it('备选表达和超出五位的原文不丢失，无配装阴阳师保持默认，作者与整理者外链完整', () => {
  expect(recommendationMembers(entryWith('SP紧那罗/雪御前'))[1].name).toBe('瑶音紧那罗 / 雪御前');
  expect(recommendationMembers(entryWith('山兔+座敷+丑女+食灵+天照+季'))).toHaveLength(7);
  expect(recommendationMembers(entryWith('石长姬'))[0].name).toBe('任意阴阳师');
  expect(first.schemeCode).toBe('|TA|f2d5aa826bb22b8eafff978e04119c91');
  expect(first.curatorUrl).toBe('https://www.bilibili.com/video/BV1nGn86uEMW/');
  expect(lineupRecommendations.find((entry) => entry.id === 'lineup-2883a41c')?.authorUrl).toBe(
    'https://www.bilibili.com/video/BV1me1TzwE83/',
  );
  expect(
    lineupRecommendations.filter((entry) => Boolean(entry.authorUrl)).length,
  ).toBeGreaterThanOrEqual(100);
  expect(lineupRecommendations.filter((entry) => Boolean(entry.curatorUrl)).length).toBe(134);
});

it('任意位置保留原顺序与多种要求，明确数量不扩写成任意剩余位置', () => {
  expect(recommendationMembers(entryWith('任意单位+石长姬')).map((member) => member.name)).toEqual([
    '任意阴阳师',
    '任意式神',
    '任意式神',
    '任意式神',
    '任意式神',
    '石长姬',
  ]);
  expect(
    recommendationMembers(entryWith('任意单位+石长姬+任意无先机增伤')).map((member) => member.name),
  ).toEqual(['任意阴阳师', '任意式神', '任意式神', '任意式神', '石长姬', '任意无先机增伤']);
  expect(recommendationMembers(entryWith('石长姬+任意3个无先机增伤')).at(-1)?.role).toBe('unknown');
});

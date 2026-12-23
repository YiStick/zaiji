/** @file 验证御魂爆率数据完整性、真实出处白名单及纯模型计算边界。 */
import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DROP_RATE_BENCHMARK_300,
  DROP_RATE_GOAL_PRESETS,
  DROP_RATE_PRIORITY_ITEMS,
  PERMANENT_DUNGEON_DROP_RATES,
  WEEKLY_BUDGET_OPTIONS,
} from '../src/features/growth-calendar/data/soul-drop-priority';
import {
  DROP_RATE_ATTRIBUTION,
  DROP_RATE_GUIDE_SECTIONS,
  DROP_RATE_PITFALLS,
  DROP_RATE_SOURCE_VIDEOS,
} from '../src/features/growth-calendar/data/soul-drop-guide';
import {
  calculateWeeklyBudget,
  formatBudgetOptionCost,
  formatDropRateMetric,
  formatStaminaNumber,
  getBenchmarkBarPercent,
  getDefaultWeeklyBudgetIds,
  getDropRateGoalPreset,
  getDropRateMatchState,
  getDungeonBarPercent,
  groupDungeonsByTrack,
  isDropRateItemMatched,
} from '../src/features/growth-calendar/model/drop-rate-calc';

/** B 站公开视频与专栏图文链接白名单正则。 */
const bilibiliVideoPattern = /^https:\/\/www\.bilibili\.com\/video\/BV[0-9A-Za-z]+$/;
const bilibiliNotePattern = /^https:\/\/www\.bilibili\.com\/read\/cv\d+$/;

describe('御魂爆率静态数据完整性与溯源白名单', () => {
  it('包含 7 项优先刷取、9 档常驻魂本、5 档目标速配与 7 节说明', () => {
    expect(DROP_RATE_PRIORITY_ITEMS).toHaveLength(7);
    expect(DROP_RATE_PRIORITY_ITEMS.filter((item) => item.tier === 'weekly')).toHaveLength(4);
    expect(DROP_RATE_PRIORITY_ITEMS.filter((item) => item.tier === 'limited')).toHaveLength(2);
    expect(DROP_RATE_PRIORITY_ITEMS.filter((item) => item.tier === 'daily')).toHaveLength(1);
    expect(PERMANENT_DUNGEON_DROP_RATES).toHaveLength(9);
    expect(DROP_RATE_GOAL_PRESETS).toHaveLength(5);
    expect(DROP_RATE_PITFALLS).toHaveLength(3);
    expect(DROP_RATE_GUIDE_SECTIONS.map((s) => s.number).join(',')).toBe('01,02,03,04,05,06,07');
  });

  it('保留真蛇待核实、永生之海日历联动、常态魂十/魂玉拆分及日蚀副产品说明', () => {
    /** zhenShe、hunHai 及常驻魂本关键项验证口径核正细节。 */
    const zhenShe = DROP_RATE_PRIORITY_ITEMS.find((item) => item.id === 'zhen-she');
    const hunHai = DROP_RATE_PRIORITY_ITEMS.find((item) => item.id === 'hun-hai');
    const hunShiNormal = PERMANENT_DUNGEON_DROP_RATES.find((item) => item.id === 'hun-shi-normal');
    const hunYuNormal = PERMANENT_DUNGEON_DROP_RATES.find((item) => item.id === 'hun-yu-normal');
    const riShiRiLun = PERMANENT_DUNGEON_DROP_RATES.find((item) => item.id === 'rishi-rilun');
    expect(zhenShe).toMatchObject({
      isPending: true,
      per100Label: '待核实',
      per100Min: null,
      per100Max: null,
      staminaPerSixMin: null,
      staminaPerSixMax: null,
    });
    expect(hunHai?.recommendedWeekdays).toEqual(['mon', 'fri']);
    expect(hunShiNormal).toMatchObject({
      per100Mid: 3.4,
      staminaPerSixMid: 29.4,
      isCorrectedSplit: true,
    });
    expect(hunYuNormal).toMatchObject({
      per100Label: '2.94–3.03',
      staminaPerSixLabel: '33–34 体',
    });
    expect(riShiRiLun?.conditionNote).toMatch(/青吉鬼.*日轮|日轮.*青吉鬼/);
    expect(DROP_RATE_BENCHMARK_300.per100Mid).toBe(3.51);
  });

  it('所有作者主页、视频链接与本地头像符合真实白名单且资源存在', () => {
    /** primaryVideos 核验 2026 与 2024 两支核心视频及对应专栏编号。 */
    const primaryVideos = DROP_RATE_SOURCE_VIDEOS.filter((video) => video.isPrimary);
    expect(DROP_RATE_ATTRIBUTION.spaceUrl).toBe('https://space.bilibili.com/103379209');
    expect(DROP_RATE_ATTRIBUTION.avatarPath).toBe('/assets/creators/kongxiang-mianlingqi.png');
    expect(existsSync(`public${DROP_RATE_ATTRIBUTION.avatarPath}`)).toBe(true);
    expect(primaryVideos.map((v) => [v.bvid, v.publishedAt, v.noteCode])).toEqual([
      ['BV1LYer6hEqj', '2026-09-17', 'cv53057560'],
      ['BV1ZJ4m1V7JK', '2024-04-13', 'cv33785121'],
    ]);
    expect(DROP_RATE_SOURCE_VIDEOS).toHaveLength(7);
    for (const video of DROP_RATE_SOURCE_VIDEOS) {
      expect(video.url).toMatch(bilibiliVideoPattern);
      expect(video.url.endsWith(video.bvid)).toBe(true);
      if (video.noteUrl) expect(video.noteUrl).toMatch(bilibiliNotePattern);
    }
  });
});

describe('每周周常预算试算', () => {
  it('默认勾选四项周常时严格等于 2,160–2,260 体/周并标注不含真蛇', () => {
    /** defaults 为内置默认勾选项列表，summary 为汇总结果。 */
    const defaults = getDefaultWeeklyBudgetIds();
    const summary = calculateWeeklyBudget(defaults);
    expect(defaults).toEqual(['budget-qiling', 'budget-hunhai', 'budget-liudao', 'budget-zhenshe']);
    expect(summary).toMatchObject({
      staminaMin: 2160,
      staminaMax: 2260,
      staminaRangeLabel: '2,160–2,260',
      estimatedSixStars: 129,
      hasPendingSixStar: true,
      sixStarLabel: '约 129+ 六星（不含真蛇）',
    });
    expect(summary.segments).toHaveLength(4);
  });

  it('勾选鸣契石与日蚀附加项、单选真蛇及空选时精确重算', () => {
    /** withExtras 叠加 300 契忆鸣契石与日蚀 50 次周加成。 */
    const withExtras = calculateWeeklyBudget([
      ...getDefaultWeeklyBudgetIds(),
      'budget-mingqi',
      'budget-rishi',
    ]);
    expect(withExtras).toMatchObject({
      staminaMin: 3390,
      staminaMax: 3505,
      estimatedSixStars: 145,
    });
    expect(calculateWeeklyBudget(['budget-hunhai'])).toMatchObject({
      staminaRangeLabel: '720',
      sixStarLabel: '约 25+ 六星',
    });
    expect(calculateWeeklyBudget(['budget-zhenshe'])).toMatchObject({
      staminaRangeLabel: '120',
      sixStarLabel: '六星产出待核实',
    });
    expect(calculateWeeklyBudget([])).toMatchObject({ staminaMin: 0, sixStarLabel: '未勾选项目' });
    expect(formatBudgetOptionCost(WEEKLY_BUDGET_OPTIONS[0])).toBe('1,200–1,300体');
    expect(formatBudgetOptionCost(WEEKLY_BUDGET_OPTIONS[1])).toBe('720体');
    expect(formatStaminaNumber(-10)).toBe('0');
    expect(formatStaminaNumber(Number.NaN)).toBe('0');
  });
});

describe('目标速配、口径格式化与条形图比例边界', () => {
  it('正确判定 5 档目标速配的匹配状态与回退方案', () => {
    expect(getDropRateGoalPreset('all').id).toBe('all');
    expect(isDropRateItemMatched('qi-ling', 'all')).toBe(true);
    expect(getDropRateMatchState('qi-ling', 'all')).toBe('neutral');
    expect(isDropRateItemMatched('hun-yu-cart', 'six-star')).toBe(true);
    expect(isDropRateItemMatched('hun-yu', 'six-star')).toBe(true);
    expect(getDropRateMatchState('zhen-she', 'six-star')).toBe('muted');
    expect(isDropRateItemMatched('hun-shi-cart', 'scatter-speed')).toBe(true);
    expect(isDropRateItemMatched('hun-wang-normal', 'scatter-speed')).toBe(false);
    expect(getDropRateMatchState('act-300', 'weekly-compact')).toBe('recommended');
    expect(isDropRateItemMatched('act-999', 'event-999')).toBe(true);
    expect(isDropRateItemMatched('act-300', 'event-999')).toBe(false);
  });

  it('切换百体产出与单六星体耗时准确格式化并处理待核实项', () => {
    expect(formatDropRateMetric(DROP_RATE_PRIORITY_ITEMS[0], 'per100')).toEqual({
      primaryValue: '7.69–8.33',
      primaryUnit: '六星/100体',
      secondaryText: '约 12–13 体/个',
    });
    expect(formatDropRateMetric(DROP_RATE_PRIORITY_ITEMS[0], 'staminaPerSix')).toEqual({
      primaryValue: '12–13',
      primaryUnit: '体/六星',
      secondaryText: '约 7.69–8.33 / 100体',
    });
    /** liuDao、hunShiCart、zhenShe 核对限定词、体后缀与待核实分支。 */
    const liuDao = DROP_RATE_PRIORITY_ITEMS[2];
    expect(formatDropRateMetric(liuDao, 'per100').secondaryText).toBe('至多 30 体/个');
    expect(formatDropRateMetric(liuDao, 'staminaPerSix').secondaryText).toBe('至少 3.33 / 100体');
    expect(formatDropRateMetric(PERMANENT_DUNGEON_DROP_RATES[0], 'per100').secondaryText).toBe(
      '约 23.5 体/个',
    );
    expect(formatDropRateMetric(DROP_RATE_PRIORITY_ITEMS[3], 'staminaPerSix')).toEqual({
      primaryValue: '待核实',
      primaryUnit: '',
      secondaryText: '无可靠公开均值',
    });
  });

  it('条形图比例钳位在 0–100 且 5 组双轨与 300 基准线对齐', () => {
    /** groups 验证 9 档魂本正确聚合成 5 组双轨对比。 */
    const groups = groupDungeonsByTrack();
    expect(groups).toHaveLength(5);
    expect(groups[0].cartItem?.id).toBe('hun-shi-cart');
    expect(groups[0].normalItem.id).toBe('hun-shi-normal');
    expect([groups[4].cartItem, groups[4].normalItem.id]).toEqual([null, 'rishi-rilun']);
    expect(groupDungeonsByTrack([])).toEqual([]);
    expect(getBenchmarkBarPercent('per100')).toBe(78);
    expect(getBenchmarkBarPercent('staminaPerSix')).toBe(78);
    expect(getDungeonBarPercent(PERMANENT_DUNGEON_DROP_RATES[0], 'per100')).toBe(95);
    expect(getDungeonBarPercent(PERMANENT_DUNGEON_DROP_RATES[8], 'staminaPerSix')).toBe(35);
    expect(getDungeonBarPercent({ per100Mid: 0, staminaPerSixMid: 0 }, 'per100')).toBe(0);
    expect(getDungeonBarPercent({ per100Mid: -5, staminaPerSixMid: -10 }, 'staminaPerSix')).toBe(0);
    expect(getDungeonBarPercent({ per100Mid: 12, staminaPerSixMid: 5 }, 'per100')).toBe(100);
    expect(getDungeonBarPercent({ per100Mid: 12, staminaPerSixMid: 5 }, 'staminaPerSix')).toBe(100);
  });
});

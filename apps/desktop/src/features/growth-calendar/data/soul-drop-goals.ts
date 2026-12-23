/** @file 5 档目标速配方案与每周周常预算试算配置，供御魂爆率页签筛选与试算使用。 */
import type { DropRateGoalPreset, WeeklyBudgetOption } from '../model/drop-rate-types';

/** 5 档玩家目标速配方案，用于一键高亮匹配卡片与魂本轨道。 */
export const DROP_RATE_GOAL_PRESETS: readonly DropRateGoalPreset[] = [
  {
    id: 'all',
    label: '全览推荐',
    tag: '保一争二总原则',
    summaryLead: '通用建议：',
    summaryBody:
      '优先清完四大周常（2,160–2,260 体/周）与限时高收益活动，日常体力优先投给普通月活 300；无花车常驻魂本普遍低效，非自选/绘卷不建议裸刷。',
    matchedPriorityIds: [],
    matchedDungeonIds: [],
    matchedDungeonGroupIds: [],
  },
  {
    id: 'six-star',
    label: '综合攒六星',
    tag: '普通玩家最优解',
    summaryLead: '缺多种套装时：',
    summaryBody:
      '盯紧「契灵兑换（7.69–8.33）」「999（4.17）」「逢魔演武/自选（4.00）」「月活 300（3.45–3.57）」与「永生之海（3.47）」；御魂自选期综合首选魂玉（虚无）。',
    matchedPriorityIds: ['qi-ling', 'hun-hai', 'feng-mo', 'act-999', 'act-300'],
    matchedDungeonIds: ['hun-yu-cart', 'hun-yu-normal'],
    matchedDungeonGroupIds: ['hun-yu'],
  },
  {
    id: 'scatter-speed',
    label: '追散件一速',
    tag: '提速专项方案',
    summaryLead: '只求一速散件时：',
    summaryBody:
      '显著提高「花车魂十（4.26 / 23.5 体）」优先级，有余力兼顾「常态魂十含痴（3.40 / 29.4 体）」与花车魂玉；但契灵（7.69–8.33）与 999（4.17）仍是散件极佳来源。',
    matchedPriorityIds: ['qi-ling', 'act-999'],
    matchedDungeonIds: ['hun-shi-cart', 'hun-shi-normal', 'hun-yu-cart'],
    matchedDungeonGroupIds: ['hun-shi', 'hun-yu'],
  },
  {
    id: 'weekly-compact',
    label: '周常精简清体',
    tag: '轻度 / 单刷友好',
    summaryLead: '时间或体力紧张：',
    summaryBody:
      '先保住四大周常（每周 2,160–2,260 体），日常只刷可单刷、省一半樱饼且强化经验极高的「普通月活 300」；跳过全部裸刷组队魂本。',
    matchedPriorityIds: ['qi-ling', 'liu-dao', 'hun-hai', 'zhen-she', 'act-300'],
    matchedDungeonIds: [],
    matchedDungeonGroupIds: [],
  },
  {
    id: 'event-999',
    label: '999 囤体取舍',
    tag: '周年庆前 3 个月',
    summaryLead: '临近 999 囤体策略：',
    summaryBody:
      '四大周常与逢魔演武等不低于 999 收益的活动依然必刷；立即停刷所有无花车魂本，体力仍紧时再酌情少刷几期普通 300（但 5 勾玉爬塔门票必买）。',
    matchedPriorityIds: ['qi-ling', 'liu-dao', 'hun-hai', 'zhen-she', 'feng-mo', 'act-999'],
    matchedDungeonIds: [],
    matchedDungeonGroupIds: [],
  },
];

/** 每周周常预算试算项：前 4 项默认勾选合计 2,160–2,260 体/周，后 2 项为可选附加试算。 */
export const WEEKLY_BUDGET_OPTIONS: readonly WeeklyBudgetOption[] = [
  {
    id: 'budget-qiling',
    name: '契灵（换 100 六星）',
    staminaMin: 1200,
    staminaMax: 1300,
    estimatedSixStars: 100,
    defaultSelected: true,
    isOptionalExtra: false,
    tone: 'main',
    note: '2,000 契忆御魂预算（不含单刷盘子 200 万金币成本）。',
  },
  {
    id: 'budget-hunhai',
    name: '永生之海（前 30 次）',
    staminaMin: 720,
    staminaMax: 720,
    estimatedSixStars: 25,
    defaultSelected: true,
    isOptionalExtra: false,
    tone: 'info',
    note: '四层组队每周前 30 次加成，按每局 100 绘本折算约 25 个六星。',
  },
  {
    id: 'budget-liudao',
    name: '六道之门（2 份赐福）',
    staminaMin: 120,
    staminaMax: 120,
    estimatedSixStars: 4,
    defaultSelected: true,
    isOptionalExtra: false,
    tone: 'success',
    note: '每周 2 份免费万象赐福，保底产出 4–8 个六星逢魔御魂。',
  },
  {
    id: 'budget-zhenshe',
    name: '真·八岐大蛇（2 轮）',
    staminaMin: 120,
    staminaMax: 120,
    estimatedSixStars: 0,
    defaultSelected: true,
    isOptionalExtra: false,
    isPendingSixStar: true,
    tone: 'warn',
    note: '每周 2 次整轮挑战共 120 体；六星均值待核实，不计入保底六星汇总。',
  },
  {
    id: 'budget-mingqi',
    name: '+ 10 鸣契石（300 契忆）',
    staminaMin: 180,
    staminaMax: 195,
    estimatedSixStars: 0,
    defaultSelected: false,
    isOptionalExtra: true,
    tone: 'secondary',
    note: '契灵商店额外换满 10 鸣契石需 300 契忆（约 180–195 体），须与 2,000 契忆御魂预算分开计算。',
  },
  {
    id: 'budget-rishi',
    name: '+ 日蚀周加成（50 次）',
    staminaMin: 1050,
    staminaMax: 1050,
    estimatedSixStars: 16,
    defaultSelected: false,
    isOptionalExtra: true,
    tone: 'muted',
    note: '每周前 50 次组队加成共 1,050 体，按 63.91 体/个折算约 16 个六星，主打蛇皮与青吉鬼。',
  },
];

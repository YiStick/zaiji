/** @file 空相面灵气公开实测视频出处、配套图文笔记链接与诚实免责声明。 */
import type { DropRateAttribution, DropRateSourceVideo } from '../model/drop-rate-types';

/** 核验引用的 B 站公开视频清单（2 支核心主参考视频 + 5 支专项复核视频）。 */
export const DROP_RATE_SOURCE_VIDEOS: readonly DropRateSourceVideo[] = [
  {
    bvid: 'BV1LYer6hEqj',
    title:
      '阴阳师大学习：半小时讲明白所有常见御魂副本活动的收益关系，为什么现在的普通玩家应该放弃八岐大蛇魂本？',
    shortTitle: '2026 全副本收益与魂本祛魅',
    publishedAt: '2026-09-17',
    url: 'https://www.bilibili.com/video/BV1LYer6hEqj',
    noteCode: 'cv53057560',
    noteUrl: 'https://www.bilibili.com/read/cv53057560',
    summary: '配套图文 cv53057560 · 约 00:26 档位表 · 约 16:27 魂玉（8.7w 体）与魂土样本对比',
    isPrimary: true,
  },
  {
    bvid: 'BV1ZJ4m1V7JK',
    title:
      '阴阳师 数据解释四大周本与魂土的收益 契灵的词条整理指南 2024年了是否还在猛刷只有契灵1/5掉率的日轮？',
    shortTitle: '2024 四大周本与日轮分析',
    publishedAt: '2024-04-13',
    url: 'https://www.bilibili.com/video/BV1ZJ4m1V7JK',
    noteCode: 'cv33785121',
    noteUrl: 'https://www.bilibili.com/read/cv33785121',
    summary:
      '配套图文 cv33785121 · 约 01:20 契灵 · 08:30 六道 · 12:30 魂海（真蛇仅核实额度与消耗）',
    isPrimary: true,
  },
  {
    bvid: 'BV13B4HerECE',
    title:
      '阴阳师 网课级魂十、魂土、魂王全方位数据科普，999和4+1该如何抉择？魂王竟是游戏最大的消费陷阱？',
    shortTitle: '2024 魂十/魂土/魂王千万体汇总',
    publishedAt: '2024-09-12',
    url: 'https://www.bilibili.com/video/BV13B4HerECE',
    noteCode: 'cv38621402',
    noteUrl: 'https://www.bilibili.com/read/cv38621402',
    summary: '千万体样本魂十/魂土/魂王对比（含痴与不含痴及 +15 强化经验精算）',
    isPrimary: false,
  },
  {
    bvid: 'BV1RJRoYZEAS',
    title: '阴阳师网课 日蚀卑弥呼1750局实测 全方位收益分析 什么情况下这个副本值得刷？',
    shortTitle: '2025 日蚀 1,750 局勘误实测',
    publishedAt: '2025-04-05',
    url: 'https://www.bilibili.com/video/BV1RJRoYZEAS',
    noteCode: 'cv41242734',
    noteUrl: 'https://www.bilibili.com/read/cv41242734',
    summary: '日蚀 1,750 局 / 36,750 体实测（作者置顶勘误 58.5 → 63.913 ≈ 64 体/六星）',
    isPrimary: false,
  },
  {
    bvid: 'BV1cSGYzGEJq',
    title:
      '阴阳师 正式服卑弥呼爬塔活动收益统计 吃到4+1的300收益非常夸张 收益比肩999 建议没刷的玩家补票',
    shortTitle: '2025 月活 300 加强 4+1 实测',
    publishedAt: '2025-05-01',
    url: 'https://www.bilibili.com/video/BV1cSGYzGEJq',
    summary: '2,382 局实测月活 300 吃 4+1 约 28.9 体/六星，并验证 5 勾玉门票收益',
    isPrimary: false,
  },
  {
    bvid: 'BV19TtdzAESc',
    title:
      '阴阳师网课 扫扫花车活动中常见的盲点，以及基于月活动加强的环境下，普通玩家还有无必要刷满每周100次4+1',
    shortTitle: '2025 花车盲点与组队 8% 暴击',
    publishedAt: '2025-08-12',
    url: 'https://www.bilibili.com/video/BV19TtdzAESc',
    noteCode: 'cv42660733',
    noteUrl: 'https://www.bilibili.com/read/cv42660733',
    summary: '详解花车 4+1 规则、组队 8% 双倍暴击及胧车单人特权 200 次 0 暴击实测',
    isPrimary: false,
  },
  {
    bvid: 'BV1qtW3zTEdm',
    title:
      '阴阳师 九周年庆活动掉率统计和收益问答，999刷不刷？勾玉门票买不买？御魂自选怎么选？为什么不推荐选招财蚌精？',
    shortTitle: '2025 九周年 999 与自选策略',
    publishedAt: '2025-09-19',
    url: 'https://www.bilibili.com/video/BV1qtW3zTEdm',
    noteCode: 'cv43095707',
    noteUrl: 'https://www.bilibili.com/read/cv43095707',
    summary: '九周年 999（9,990 局 24.30 体/六星）大样本实测与自选「物以稀为贵」原则',
    isPrimary: false,
  },
];

/** 数据支持作者档案、致谢链与诚实免责声明。 */
export const DROP_RATE_ATTRIBUTION: DropRateAttribution = {
  creatorId: 'kongxiang-mianlingqi',
  creatorName: '空相面灵气',
  uid: '103379209',
  tagline: 'B 站 UID 103379209 · 硬核掉率实测',
  spaceUrl: 'https://space.bilibili.com/103379209',
  avatarPath: '/assets/creators/kongxiang-mianlingqi.png',
  creditSummary:
    '本页数据与优先级口径鸣谢 B 站 UP 主空相面灵气公开实测与图文笔记（原视频汇总鸣谢米格酱啦、海贼王工作室等社区统计）。',
  communityCredits: ['空相面灵气', '米格酱啦', '海贼王工作室', 'yEs_1_do'],
  footnote:
    '参考空相面灵气 2024（BV1ZJ4m1V7JK）/ 2026（BV1LYer6hEqj）公开实测视频与配套图文笔记 · 周本引用 2024 资料，其余副本引用 2026 资料 · 非官方概率，活动规则与掉率以游戏内当期为准；真·八岐大蛇因无公开可靠均值统计保留「待核实」。',
  guideLead:
    '适合体力有限、希望补齐整体套装的普通玩家（“保一争二”思路）。收益高低要结合御魂池、自选价值、副产品（青吉鬼/蛇皮）和个人目标一起看，单刷与组队口径不可混用。',
  soloWarning:
    '魂十/魂玉/魂土/魂王统计均强绑定「组队 + 开御魂加成」。单刷无 8% 组队双倍暴击且体力多耗 50%（作者自测胧车单人特权 200 次 0 暴击）；纯单刷高收益去向为月活 300 / 999 / 六道 / 契灵。另已按原视频图 55 将「常态魂十含痴 29.4 体（3.40）」与「常态魂玉含痴 33–34 体（2.94–3.03）」独立拆开展示。',
};

/** @file 9 档常驻魂本横评数据与双轨分组说明，统一按组队、开御魂加成且含痴卷口径整理。 */
import type { DropRateDungeonItem, DropRateDungeonTrackMeta } from '../model/drop-rate-types';

/** 普通月活 300 对照基准线及条形图上限常量，用于直观对照常驻魂本产出断层。 */
export const DROP_RATE_BENCHMARK_300 = {
  /** 基准名称。 */
  label: '普通月活 300',
  /** 每 100 体力六星产出区间文案。 */
  per100Label: '3.45–3.57',
  /** 每 100 体力六星产出中位参考值（用于基准虚线位置）。 */
  per100Mid: 3.51,
  /** 单六星消耗体力区间文案。 */
  staminaPerSixLabel: '28–29 体',
  /** 单六星消耗体力中位参考值（单位：体力）。 */
  staminaPerSixMid: 28.5,
  /** 横评条形图满格对应的每 100 体力六星上限。 */
  chartMaxPer100: 4.5,
} as const;

/** 9 档常驻魂本横评明细（按六星产出由高到低排列，独立拆分魂十与魂玉无花车含痴档）。 */
export const PERMANENT_DUNGEON_DROP_RATES: readonly DropRateDungeonItem[] = [
  {
    id: 'hun-shi-cart',
    groupId: 'hun-shi',
    name: '魂十（有花车·含痴）',
    hasCart: true,
    trackLabel: '有花车 4+1',
    tierLabel: '二档末游',
    per100Label: '约 4.26',
    per100Mid: 4.26,
    staminaPerSixLabel: '23.5 体',
    staminaPerSixMid: 23.5,
    conditionNote: '花车 4+1 六星 ×1.25；仅 23 种旧御魂池，耗时与加成消耗高。',
    verdict: '按需补充，仅适合极端追散件一速的玩家。',
  },
  {
    id: 'hun-yu-cart',
    groupId: 'hun-yu',
    name: '魂玉 / 虚无（有花车·含痴）',
    hasCart: true,
    trackLabel: '有花车 4+1',
    tierLabel: '二档末游',
    per100Label: '3.57–3.70',
    per100Mid: 3.64,
    staminaPerSixLabel: '27–28 体',
    staminaPerSixMid: 27.5,
    conditionNote: '花车 4+1；含 6 种本家新御魂池，御魂自选综合最优。',
    verdict: '按需补充，清完周常与限时活动有余力再刷。',
  },
  {
    id: 'hun-tu-cart',
    groupId: 'hun-tu',
    name: '魂土 / 悲鸣（有花车·含痴）',
    hasCart: true,
    trackLabel: '有花车 4+1',
    tierLabel: '三档上游',
    per100Label: '3.45–3.57',
    per100Mid: 3.51,
    staminaPerSixLabel: '28–29 体',
    staminaPerSixMid: 28.5,
    conditionNote: '花车 4+1 下六星数量才追平普通月活 300，但缺少稀有全池御魂。',
    verdict: '按需补充，偏向中氪以上或特定套装需求。',
  },
  {
    id: 'hun-shi-normal',
    groupId: 'hun-shi',
    name: '魂十（无花车·含痴）',
    hasCart: false,
    trackLabel: '无花车含痴',
    tierLabel: '三档末游',
    per100Label: '约 3.40',
    per100Mid: 3.4,
    staminaPerSixLabel: '29.4 体',
    staminaPerSixMid: 29.4,
    isCorrectedSplit: true,
    conditionNote: '原视频图 55 与 BV13B4HerECE 明确为 29.4 体/个（不含痴 43.6 体），已独立拆出。',
    verdict: '不宜多刷，因旧魂池较窄不作日常主力（绘卷/追速例外）。',
  },
  {
    id: 'hun-yu-normal',
    groupId: 'hun-yu',
    name: '魂玉 / 虚无（无花车·含痴）',
    hasCart: false,
    trackLabel: '无花车含痴',
    tierLabel: '三档末游',
    per100Label: '2.94–3.03',
    per100Mid: 2.99,
    staminaPerSixLabel: '33–34 体',
    staminaPerSixMid: 33.5,
    conditionNote: '8.7 万体力实测，不含痴 42.34 体/个；御魂自选另算，绘卷期勿刷魂玉。',
    verdict: '不宜多刷，非自选与无花车不建议日常裸刷。',
  },
  {
    id: 'hun-wang-cart',
    groupId: 'hun-wang',
    name: '魂王 / 神罚（有花车·含痴）',
    hasCart: true,
    trackLabel: '有花车 4+1',
    tierLabel: '三档末游',
    per100Label: '2.78–2.86',
    per100Mid: 2.82,
    staminaPerSixLabel: '35–36 体',
    staminaPerSixMid: 35.5,
    conditionNote: '即便叠满花车与痴卷，六星产出仍明显低于普通月活 300。',
    verdict: '不宜多刷，非自选不建议投入体力。',
  },
  {
    id: 'hun-tu-normal',
    groupId: 'hun-tu',
    name: '魂土 / 悲鸣（无花车·含痴）',
    hasCart: false,
    trackLabel: '无花车含痴',
    tierLabel: '四档上游',
    per100Label: '约 2.78',
    per100Mid: 2.78,
    staminaPerSixLabel: '36 体',
    staminaPerSixMid: 36,
    isLowTier: true,
    conditionNote: '不含痴 47.6 体/个；强绑定组队与加成，单刷无 8% 暴击且体耗多 50%。',
    verdict: '不宜多刷，不作普通玩家主要体力去向。',
  },
  {
    id: 'hun-wang-normal',
    groupId: 'hun-wang',
    name: '魂王 / 神罚（无花车·含痴）',
    hasCart: false,
    trackLabel: '无花车含痴',
    tierLabel: '四档末游',
    per100Label: '约 2.27',
    per100Mid: 2.27,
    staminaPerSixLabel: '44.1 体',
    staminaPerSixMid: 44.1,
    isLowTier: true,
    conditionNote: '不含痴 52.9 体/个，+15 强化经验需 540.6 体；绘卷期同样勿刷魂王。',
    verdict: '不宜多刷，非自选强烈不建议碰。',
  },
  {
    id: 'rishi-rilun',
    groupId: 'rishi-rilun',
    name: '日蚀 / 日轮之陨（常态·有周加成）',
    hasCart: false,
    trackLabel: '常态周加成',
    tierLabel: '四档上游 / 末游',
    per100Label: '约 1.56',
    per100Mid: 1.56,
    staminaPerSixLabel: '64 体',
    staminaPerSixMid: 64,
    isLowTier: true,
    conditionNote:
      '日蚀 1,750 局置顶勘误 63.91 体（周前 50 次 1,050 体），日轮周前 150 次约 62.5–64 体；日蚀金紫蛇皮与青吉鬼产出领先且含无刀取/奉海图，与日轮综合收益不同。',
    verdict: '不宜多刷六星；日蚀缺新套、蛇皮或青吉鬼时可酌情提权，日轮不推荐。',
  },
];

/** 5 组常驻魂本双轨横评展示元信息，与 9 档条目通过 groupId 关联。 */
export const DUNGEON_TRACK_META: readonly DropRateDungeonTrackMeta[] = [
  {
    groupId: 'hun-shi',
    name: '魂十 · 八岐大蛇十层',
    desc: '仅 23 种旧御魂池 · 耗时与加成消耗高',
    verdict:
      '花车期适合极端追散件一速；无花车含痴已按原视频图 55 独立拆出（29.4 体，不含痴 43.6 体），仍因池窄不作日常主力。',
    correctedBadge: '核正拆分：常态魂十 29.4 体',
  },
  {
    groupId: 'hun-yu',
    name: '魂玉 · 虚无',
    desc: '8.7 万体实测 · 含 6 种本家新御魂池',
    verdict:
      '御魂自选综合最优；花车期有余力可补，无花车裸刷（33–34 体，不含痴 42.34 体）不宜多刷；绘卷期勿刷魂玉。',
  },
  {
    groupId: 'hun-tu',
    name: '魂土 · 悲鸣',
    desc: '突破券与蛇皮较高，但痴卷稀释本家池',
    verdict:
      '有花车时六星数量才刚追平普通 300；无花车常态（36 体，不含痴 47.6 体）处于四档，普通玩家不建议日常裸刷。',
  },
  {
    groupId: 'hun-wang',
    name: '魂王 · 神罚',
    desc: '单六星体耗极高（+15 经验需 540.6 体）',
    verdict:
      '即使叠满花车仍远低于普通 300；常态含痴 44.1 体（不含痴 52.9 体），非自选强烈不建议碰，绘卷勿刷。',
  },
  {
    groupId: 'rishi-rilun',
    name: '日蚀 / 日轮之陨',
    desc: '每周前 50 次（日蚀）/ 150 次（日轮）',
    verdict:
      '六星仅约契灵的 1/5（日蚀 1,750 局勘误 63.91 体，日轮 62.5 体）；但日蚀金紫蛇皮与青吉鬼产出第一、含无刀取/奉海图，不可与日轮等同。',
  },
];

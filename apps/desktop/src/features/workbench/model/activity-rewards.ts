/** @file 经公开公告核对的活动奖励，按名称和开始日期对应期次。 */
import type { OfficialNotice } from './official-notice';
import type { VersionActivity } from './types';

/** 公告列出的主要收益和获取条件，适用于匹配期次。 */
export interface ActivityRewardSummary {
  /** 每行包含一组奖励及对应的掉落、兑换或达成条件。 */
  readonly rewards: readonly string[];
  /** 核对奖励的公开公告链接及展示名称。 */
  readonly source: { readonly label: string; readonly url: string };
}

/** 期次以活动日历中的名称与开始日期识别。 */
interface ActivityRewardEdition extends ActivityRewardSummary {
  /** 同名活动会复刻，以当期首日区分奖励和次数。 */
  readonly title: string;
  readonly start: string;
}

/** 官网 11 月 25 日维护公告，用于核对限时御魂和逢魔加成。 */
const novemberMaintenance = {
  label: '11 月 25 日维护公告',
  url: 'https://yys.163.com/news/update/20261124/23024_1320575.html',
};

/** 游戏快照提供活动期次，公告提供奖励及获取条件。 */
const editions: readonly ActivityRewardEdition[] = [
  {
    title: '寻龙逐英赛年',
    start: '2026-07-06',
    rewards: [
      '参与斗技获取赛年荣誉，可兑换晴明配饰「玉潜龙」「碧霄龙」、斗技面具和匹配折扇。',
      '赛年总积分前十可获得「百鬼之主」头像框。',
    ],
    source: {
      label: '阴阳师官方赛年公告',
      url: 'https://www.sina.cn/news/detail/5315585850475911.html',
    },
  },
  {
    title: '「逢魔之时」探索寮勋章翻倍',
    start: '2026-11-25',
    rewards: ['完成 4 次「现世逢魔」后获得的阴阳寮勋章翻倍。'],
    source: novemberMaintenance,
  },
  {
    title: '酣眠遐梦',
    start: '2026-11-25',
    rewards: [
      '完成活动任务并累积璨梦之尘，可解锁头饰「眷梦温香」、御行达摩碎片和金币。',
      '参与「全寮解梦」可为阴阳寮赢取寮资金。',
    ],
    source: {
      label: '阴阳师官方活动公告',
      url: 'https://www.taptap.cn/moment/872512419610494889',
    },
  },
  {
    title: '绘星筑愿',
    start: '2026-11-25',
    rewards: [
      '共绘星图可获得「狐绒星愿」头像框，全服绘制完成可领取「星星画册」。',
      '看完活动剧情可领取插画「星韵共谱」。',
      '公益礼包含小动物「不相狐狐」和「星愿狐卫」空间徽章。',
    ],
    source: {
      label: '阴阳师官方活动公告',
      url: 'https://www.taptap.cn/moment/874005717932049674',
    },
  },
  {
    title: '幸运蹦蹦跳',
    start: '2026-11-25',
    rewards: [
      '助力山兔跳跃有机会获得 6 星太鼓、御行达摩及碎片、神秘的符咒和勾玉。',
      '累计跳跃达指定次数可获得珍品 6 星御魂等奖励。',
      '好运萝卜币可兑换鬼兵部皮肤「奎狼之豪」及进阶版「奎狼之豪·宿星」。',
    ],
    source: {
      label: '阴阳师官方活动公告',
      url: 'https://www.taptap.cn/moment/872875124389318638',
    },
  },
  {
    title: '御魂自选',
    start: '2026-11-28',
    rewards: ['八岐大蛇副本可自选 4 种掉落御魂，每天前 120 次生效。'],
    source: novemberMaintenance,
  },
];

/** 查找同一期活动的公开奖励。@param activity 游戏日历名称和起始日期。@param notices 最近有效的官网公告。@returns 已核对的摘要，缺失时保留未知。 */
export function rewardsForActivity(
  activity: Pick<VersionActivity, 'title' | 'start'>,
  notices: readonly OfficialNotice[] = [],
): ActivityRewardSummary | undefined {
  /** title 允许配置行在名称两侧带空格。 */
  const title = activity.title.trim();
  /** curated 保留已经整理过的当期奖励，官方正文用于补齐其他活动。 */
  const curated = editions.find(
    (edition) => edition.title === title && edition.start === activity.start,
  );
  if (curated) return curated;

  for (const notice of notices) {
    /** excerpt 必须同时匹配名称和开始日期；同名复刻不沿用上期内容。 */
    const excerpt = notice.activities.find(
      (item) => item.start === activity.start && item.names.includes(title),
    );
    if (excerpt)
      return {
        rewards: excerpt.rewards,
        source: { label: '网易官方维护公告', url: notice.url },
      };
  }
  return undefined;
}

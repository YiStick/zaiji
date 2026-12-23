/** @file 按用户提供的攻略概括每日与每周清单，不推断游戏完成状态。 */
import type { TaskPeriod, WorkbenchTask } from './types';

/** 按周期分别列出任务；文案概括来源建议，不承诺固定资源收益。 */
export const workbenchTasks: Record<TaskPeriod, readonly WorkbenchTask[]> = {
  daily: [
    {
      id: 'foster',
      title: '结界寄养',
      detail: '检查寄养位，按需选择太鼓或斗鱼',
      tag: '优先安排',
    },
    { id: 'region', title: '地域鬼王', detail: '根据阵容选择挑战，检查奖励', tag: '每日' },
    { id: 'nian-kraken', title: '年兽与石距', detail: '按需参与，结合体力预算安排', tag: '按需' },
    { id: 'monster', title: '金币与经验妖怪', detail: '按养成需求参与，记得检查加成', tag: '按需' },
    {
      id: 'dashen-checkin',
      title: '大神每日签到',
      detail: '打开网易大神，完成每日签到',
      tag: '每日',
    },
    {
      id: 'bounty',
      title: '悬赏封印',
      detail: '留意两轮悬赏，优先勾玉与体力任务',
      tag: '分时完成',
    },
    { id: 'fengmo', title: '逢魔之时', detail: '17:00 后参与，记得检查奖励', tag: '限时' },
    {
      id: 'guild-hunt',
      title: '寮活动与狩猎战',
      detail: '查看所在阴阳寮当天的活动安排',
      tag: '寮内安排',
    },
    { id: 'guild', title: '阴阳寮任务', detail: '完成寮任务，按需刷新御灵类委派', tag: '每日' },
    { id: 'realm', title: '结界突破', detail: '根据突破券和阵容情况安排', tag: '每日' },
    {
      id: 'summon',
      title: '免费召唤与商店',
      detail: '检查免费召唤资格与每日免费碎片',
      tag: '随手领取',
    },
    { id: 'guild-energy', title: '寮体力领取', detail: '检查阴阳寮的体力补给', tag: '随手领取' },
    { id: 'assist', title: '亲友协战50次', detail: '按自己的时间分批完成', tag: '每日' },
    { id: 'pet', title: '宠物照料', detail: '喂养常用宠物，再参与一次御魂', tag: '每日' },
    { id: 'friend', title: '友情点与吉闻', detail: '收送友情点，查看吉闻奖励', tag: '随手领取' },
  ],
  weekly: [
    {
      id: 'share',
      title: '图鉴与副本分享',
      detail: '检查图鉴、地域鬼王和秘闻分享奖励',
      tag: '随手领取',
    },
    {
      id: 'medal-shop',
      title: '勋章商店',
      detail: '检查黑蛋、蓝票与体力的兑换需求',
      tag: '优先安排',
    },
    { id: 'honor-shop', title: '荣誉商店', detail: '按预算兑换蓝票与黑蛋碎片', tag: '每周' },
    {
      id: 'soul-shop',
      title: '御魂与御灵券兑换',
      detail: '检查秘卷书童礼盒和御灵境之钥',
      tag: '按需',
    },
    {
      id: 'guild-shop',
      title: '寮功勋与抽奖箱',
      detail: '查看神社商店和本周抽奖次数',
      tag: '每周',
    },
    { id: 'duel', title: '斗技与百鬼弈', detail: '按目标段位安排，检查协同斗技', tag: '自行规划' },
    {
      id: 'eternity-bonus',
      title: '永生之海翻倍奖励',
      detail: '检查本周翻倍奖励次数，按需参与',
      tag: '每周',
    },
    { id: 'true-orochi', title: '真蛇2次', detail: '按自己的时间分两次完成', tag: '每周' },
    { id: 'pact', title: '契灵周目标', detail: '按体力预算安排挑战与商店兑换', tag: '养成' },
    { id: 'charm-shop', title: '魅力商店', detail: '检查蓝票及碎片，按金币预算参与', tag: '按需' },
  ],
};

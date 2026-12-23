/** @file 将角色快照的个人斗技积分匹配到已核对的游戏图标。 */

/** 一个积分范围及档案界面使用的段位名称和本地图标。 */
interface DuelRank {
  /** 进入该段位所需的最低积分。 */
  minimum: number;
  /** 徽记的完整名称，供辅助技术与悬停提示使用。 */
  name: string;
  /** 经游戏画面核对的面具或星级素材地址。 */
  icon: string;
}

/** DUEL_ICONS 为离线素材目录；通用积分图标用于段位未确定时。 */
const DUEL_ICONS = '/assets/duel-ranks';
export const profileDuelScoreIcon = `${DUEL_ICONS}/score.png`;

/** 按最低积分降序匹配。3000 分起用游戏星级图标表示名士及以上。 */
const DUEL_RANKS: readonly DuelRank[] = [
  { minimum: 3000, name: '名士及以上', icon: `${DUEL_ICONS}/stars.png` },
  { minimum: 2700, name: '九段', icon: `${DUEL_ICONS}/rank-9.png` },
  { minimum: 2400, name: '八段', icon: `${DUEL_ICONS}/rank-8.png` },
  { minimum: 2200, name: '七段', icon: `${DUEL_ICONS}/rank-7.png` },
  { minimum: 2000, name: '六段', icon: `${DUEL_ICONS}/rank-6.png` },
  { minimum: 1800, name: '五段', icon: `${DUEL_ICONS}/rank-5.png` },
  { minimum: 1600, name: '四段', icon: `${DUEL_ICONS}/rank-4.png` },
  { minimum: 1400, name: '三段', icon: `${DUEL_ICONS}/rank-3.png` },
  { minimum: 1200, name: '二段', icon: `${DUEL_ICONS}/rank-2.png` },
  { minimum: 1001, name: '一段', icon: `${DUEL_ICONS}/rank-1.png` },
];

/**
 * 用个人斗技积分核对段位徽记。
 * @param score 快照中的个人斗技积分，可能未读取。
 * @returns 可判断的段位徽记，积分缺失、无效或未达一段时返回空值。
 */
export function profileDuelRank(score: number | null | undefined): DuelRank | undefined {
  if (typeof score !== 'number' || !Number.isSafeInteger(score)) return undefined;
  return DUEL_RANKS.find((rank) => score >= rank.minimum);
}

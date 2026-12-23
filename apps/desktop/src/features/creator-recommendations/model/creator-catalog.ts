/** @file 聚合分赛道静态博主数据、平台/赛道元数据及安全站内搜索 URL 生成规则。 */
import guildCreatorsData from '../data/guild-creators.json';
import pveCreatorsData from '../data/pve-creators.json';
import pvpCreatorsData from '../data/pvp-creators.json';
import type {
  CreatorCategory,
  CreatorCategoryMeta,
  CreatorPlatform,
  CreatorPlatformMeta,
  CreatorProfile,
} from './creator-types';

/** 三大玩法赛道的固定展示顺序。 */
export const CREATOR_CATEGORIES: readonly CreatorCategory[] = ['pve', 'pvp', 'guild'];

/** 四大社交与视频平台的固定展示顺序。 */
export const CREATOR_PLATFORMS: readonly CreatorPlatform[] = [
  'bilibili',
  'douyin',
  'xiaohongshu',
  'weibo',
];

/** 三大玩法赛道的中文名称与描述元数据。 */
export const CREATOR_CATEGORY_META: Readonly<Record<CreatorCategory, CreatorCategoryMeta>> = {
  pve: {
    id: 'pve',
    label: 'PVE 攻略',
    shortLabel: 'PVE',
    description: '超鬼王、魂王神罚、活动爬塔、契灵、逢魔与御魂整理方案',
  },
  pvp: {
    id: 'pvp',
    label: '斗技 PVP',
    shortLabel: '斗技',
    description: '名士/大名士/百星上分、翻牌博弈、挂机轮椅与低配挖土',
  },
  guild: {
    id: 'guild',
    label: '道馆与寮战',
    shortLabel: '道馆',
    description: '顺位道馆攻防、馆主博、结界突破、狭间暗域与僵尸寮',
  },
};

/** 四大平台的中文名称及已核实主页域名约束。 */
export const CREATOR_PLATFORM_META: Readonly<Record<CreatorPlatform, CreatorPlatformMeta>> = {
  bilibili: {
    id: 'bilibili',
    label: 'B站',
    shortLabel: 'B站',
    verifiedHosts: ['space.bilibili.com'],
  },
  douyin: {
    id: 'douyin',
    label: '抖音',
    shortLabel: '抖音',
    verifiedHosts: ['www.douyin.com', 'm.douyin.com'],
  },
  xiaohongshu: {
    id: 'xiaohongshu',
    label: '小红书',
    shortLabel: '小红书',
    verifiedHosts: ['www.xiaohongshu.com'],
  },
  weibo: {
    id: 'weibo',
    label: '微博',
    shortLabel: '微博',
    verifiedHosts: ['weibo.com', 'm.weibo.cn'],
  },
};

/** 筛选栏展示的高频玩法场景快捷词。 */
export const CREATOR_HOT_SCENES: readonly string[] = [
  '超鬼王',
  '魂王',
  '御魂整理',
  '契灵',
  '大名士',
  '道馆',
  '狭间暗域',
];

/** PVE 赛道静态博主列表（20 位）。 */
const pveCreators: readonly CreatorProfile[] = pveCreatorsData as readonly CreatorProfile[];

/** 斗技赛道静态博主列表（14 位）。 */
const pvpCreators: readonly CreatorProfile[] = pvpCreatorsData as readonly CreatorProfile[];

/** 道馆赛道静态博主列表（10 位）。 */
const guildCreators: readonly CreatorProfile[] = guildCreatorsData as readonly CreatorProfile[];

/** 全赛道去重后的活跃博主总表，按 PVE、斗技、道馆顺序汇总（共 44 位）。 */
export const ALL_CREATORS: readonly CreatorProfile[] = [
  ...pveCreators,
  ...pvpCreators,
  ...guildCreators,
];

/**
 * 为仅确认昵称的平台账号生成安全公开的站内搜索地址。
 * @param platform 目标平台标识。
 * @param keyword 搜索关键词或博主昵称，会自动去除首尾空白并进行 URL 编码。
 * @returns 指向对应平台官方公开搜索页的 HTTPS 地址。
 */
export function buildPlatformSearchUrl(platform: CreatorPlatform, keyword: string): string {
  /** encoded 统一使用 encodeURIComponent 编码，避免特殊符号破坏查询参数。 */
  const encoded = encodeURIComponent(keyword.trim());
  switch (platform) {
    case 'bilibili':
      return `https://search.bilibili.com/upuser?keyword=${encoded}`;
    case 'douyin':
      return `https://www.douyin.com/search/${encoded}?type=user`;
    case 'xiaohongshu':
      return `https://www.xiaohongshu.com/search_result?keyword=${encoded}`;
    case 'weibo':
      return `https://s.weibo.com/user?q=${encoded}`;
  }
}

/**
 * 获取博主在指定平台的推荐站内搜索关键词。
 * @param creator 博主档案。
 * @param platform 目标平台标识。
 * @returns 优先返回平台显式配置的搜索词，其次平台昵称，未入驻时回退为主昵称。
 */
export function getPlatformSearchKeyword(
  creator: CreatorProfile,
  platform: CreatorPlatform,
): string {
  /** entry 为该平台的核验或昵称记录，缺失时回退为博主主名称。 */
  const entry = creator.platforms[platform];
  if (!entry) return creator.name;
  if (entry.status === 'nickname' && entry.searchQuery) return entry.searchQuery;
  return entry.handle;
}

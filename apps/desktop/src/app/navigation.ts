/** @file 应用导航组合共享页面资料、23 枚专属和风图标和菜单归属，名称与页面保持一致。 */
import type { PageDefinition } from '../shared/page-definitions';
import { pageDefinitions } from '../shared/page-definitions';
import type { NavigationIconName } from './components/NavigationIcon';

/** 页面资料的稳定键名，与导航标识保持一致。 */
export type PageId = keyof typeof pageDefinitions;

/** 导航项在共享页面契约上补充应用图标及菜单标识。 */
export interface NavigationItem extends PageDefinition {
  /** 页面稳定编号。 */
  readonly id: PageId;
  /** 导航名称来自共享页面标题，不单独维护第二份文案。 */
  readonly name: string;
  /** 已登记的语义和风图标。 */
  readonly icon: NavigationIconName;
}

/** 创建导航项。@param id 共享页面编号。@param icon 导航图标。@returns 与页面一致的导航资料。 */
function navigationItem(id: PageId, icon: NavigationIconName): NavigationItem {
  /** page 为标题、用途和布局的唯一资料来源。 */
  const page = pageDefinitions[id];
  return { id, name: page.title, icon, ...page };
}

/** 当前可访问的主菜单配置（10 个一级入口，总计覆盖全部 23 枚页面图标）。 */
export const navigation: readonly NavigationItem[] = [
  navigationItem('workbench', 'workbench'),
  navigationItem('growth', 'growth-group'),
  navigationItem('reading', 'account-read'),
  navigationItem('windows', 'multi-launch'),
  navigationItem('analysis', 'analysis-group'),
  navigationItem('lineups', 'lineup-group'),
  navigationItem('tools', 'toolbox-group'),
  navigationItem('desktop-pet', 'desktop-pet'),
  navigationItem('settings', 'settings'),
  navigationItem('help', 'help'),
];

/** 游戏资产是数据分析下的子页面，不重复添加一级入口。 */
export const gameAssetsPage = navigationItem('game-assets', 'assets');
/** 御魂计算与游戏资产同属数据分析。 */
export const soulCalculatorPage = navigationItem('soul-calculator', 'soul-calculator');
/** 逢魔答题作为工具箱子页面。 */
const fengmoPage = navigationItem('fengmo', 'fengmo');
/** 虚拟定位同为工具箱子页面，使用定位御守图标。 */
const virtualLocationPage = navigationItem('virtual-location', 'virtual-location');
/** 阵容管理的三个子页面依次提供推荐、配置和博主内容入口。 */
const lineupPages: readonly NavigationItem[] = [
  navigationItem('lineup-recommendations', 'lineup-recommendations'),
  navigationItem('lineup-configurations', 'lineup-configurations'),
  navigationItem('creator-recommendations', 'creator-recommendations'),
];
/** 菜单分组同时用于侧栏和面包屑。 */
export const navigationGroups: Readonly<Record<string, readonly NavigationItem[]>> = {
  /** 养成规划提供御魂刷取日历、结界卡合成计划与式神养成推荐。 */
  growth: [
    navigationItem('growth-calendar', 'growth-calendar'),
    navigationItem('realm-card-synthesis', 'realm-card-synthesis'),
    navigationItem('shikigami-recommendations', 'shikigami-recommendations'),
  ],
  /** 数据分析覆盖游戏资产、玩家方案、御魂计算、御魂分析与御魂整理。 */
  analysis: [
    gameAssetsPage,
    navigationItem('team-presets', 'team-presets'),
    soulCalculatorPage,
    navigationItem('soul-analysis', 'soul-analysis'),
    navigationItem('soul-discard', 'soul-discard'),
  ],
  lineups: lineupPages,
  tools: [fengmoPage, virtualLocationPage],
};

/** 顶栏展示「当前角色切换器 + 一键星标 + 读取状态 + 更新数据」的页面白名单（依赖当前角色或支持快照体检的 10 个页面）。 */
export const ROLE_CONTEXT_SECTIONS: ReadonlySet<PageId> = new Set<PageId>([
  'workbench',
  'realm-card-synthesis',
  'shikigami-recommendations',
  'reading',
  'game-assets',
  'team-presets',
  'soul-calculator',
  'soul-analysis',
  'soul-discard',
  'lineup-configurations',
]);

/**
 * 判断当前导航页面是否应在顶栏展示当前角色上下文与读取状态。
 * @param section 当前导航页面稳定编号。
 * @returns 属于 10 个角色相关页面时返回 true，其余静态、配置与工具页面返回 false。
 */
export function shouldShowTopbarRoleContext(section: string): boolean {
  return (ROLE_CONTEXT_SECTIONS as ReadonlySet<string>).has(section);
}

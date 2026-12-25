/** @file 官网式神轻量索引与逐星逐级离线面板入口。 */
import type { HeroReference } from '../hero-panels/panel-data';
import { decodePanel, decodeTable } from '../hero-panels/panel-data';
import type { PanelStats } from './panel';

/** 索引随页面加载，完整等级表按式神及觉醒状态加载。 */
const indices = import.meta.glob<HeroReference[]>('../hero-panels/index/*.json', {
  eager: true,
  import: 'default',
});
const tables = import.meta.glob<unknown>('../hero-panels/data/*.json', { import: 'default' });
/** 游戏稀有度展示排序权重：UR > SP > SSR > SR > R > N。 */
const HERO_RARITY_ORDER: Readonly<Record<string, number>> = {
  UR: 0,
  SP: 1,
  SSR: 2,
  SR: 3,
  R: 4,
  N: 5,
};

/** 官网全部可计算式神，不包含素材；按品级（UR→N）与官方编号降序（新式神优先）排列。 */
export const heroReferences = Object.values(indices)
  .flat()
  .sort((a, b) => {
    const rarityDiff = (HERO_RARITY_ORDER[a.rarity] ?? 99) - (HERO_RARITY_ORDER[b.rarity] ?? 99);
    if (rarityDiff !== 0) return rarityDiff;
    return Number(b.id) - Number(a.id) || a.name.localeCompare(b.name, 'zh-CN');
  });
/** 初始式神。 */
export const defaultHeroName = '须佐之男';

/** 返回稀有度。@param name 选择器名称。@returns 已知分类或未知。 */
export function referenceRarity(name: string): string {
  return heroReferences.find((item) => item.name === name)?.rarity ?? '未知';
}

/** 返回默认面板副本。@param hero 式神索引。@returns 可编辑面板。 */
export function referencePanel(hero: HeroReference): PanelStats {
  /** 损坏数据不能继续参与计算。 */
  const panel = decodePanel(hero.panel);
  if (!panel) throw new Error('式神默认属性资料损坏');
  return panel;
}

/** 加载指定形态。@param id 官网编号。@param star 星级。@param level 等级。@param awake 是否觉醒。@returns 原始精度的官网面板。 */
export async function loadHeroPanel(
  id: string,
  star: number,
  level: number,
  awake: boolean,
): Promise<PanelStats> {
  if (
    !Number.isInteger(star) ||
    star < 2 ||
    star > 6 ||
    !Number.isInteger(level) ||
    level < 1 ||
    level > star * 5 + 10
  )
    throw new Error('式神星级或等级超出范围');
  /** 仅载入一个形态的 150 个实际面板。 */
  const loader = tables[`../hero-panels/data/${id}-${awake ? 1 : 0}.json`];
  if (!loader) throw new Error('没有此式神形态的官方资料');
  const table = decodeTable(await loader(), id, awake);
  const panel = table && decodePanel(table.stars[star - 2][level - 1]);
  if (!panel) throw new Error('式神等级属性资料损坏');
  return panel;
}

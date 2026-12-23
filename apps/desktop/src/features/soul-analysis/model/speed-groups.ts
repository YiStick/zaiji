/** @file 定义板块一（一速御魂）五大分组共 42 项监控清单，严格绑定 `soul-catalog.json` 套装编号。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';
import type { SpeedGroupCategory, SpeedGroupItemDef, SpeedSolveModes } from './speed-types';

/** 套装编号到标准名称的映射表。 */
const catalogNames: Readonly<Record<string, string>> = soulCatalog;

/** 五大分组的固定顺序与中文标题说明。 */
export const SPEED_GROUP_META: ReadonlyArray<{
  readonly category: SpeedGroupCategory;
  readonly title: string;
  readonly description: string;
}> = [
  {
    category: 'basic',
    title: '基础与功能一速',
    description: '散件 1~4 速严格独占不复用，涵盖命抗一速与常用功能套装。',
  },
  {
    category: 'hit',
    title: '命中套装一速',
    description: '控制与功能命中套装，支持切换 4 号位主命中极限速与总命中 ≥150%。',
  },
  {
    category: 'resist',
    title: '抵抗套装一速',
    description: '后手反打与驱散抵抗套装，支持切换 4 号位主抵抗极限速与总抵抗 ≥150%。',
  },
  {
    category: 'offense',
    title: '输出套装一速',
    description: '主流输出套装速度上限，支持切换纯速度极限与满暴输出速。',
  },
  {
    category: 'other',
    title: '其他防御与功能套装',
    description: '常用防御、保护与续航类套装一速上限。',
  },
];

/** 默认一速分析口径配置。 */
export const DEFAULT_SPEED_MODES: SpeedSolveModes = {
  threshold: 'true17',
  hitMode: 'slot4_hit',
  resistMode: 'slot4_res',
  offenseMode: 'pure_speed',
  baseCrit: 0.1,
};

/** 构造指定套装一速项。@param category 所属分组。@param suitId 套装编号。@returns 静态项定义。 */
function setItem(category: SpeedGroupCategory, suitId: string): SpeedGroupItemDef {
  return {
    id: `${category}-${suitId}`,
    label: catalogNames[suitId] ?? `未知套装(${suitId})`,
    category,
    kind: 'set',
    suitId,
  };
}

/** 基础与功能分组中已显式列出的 7 套功能御魂编号（用于「其他套装满速」去重）。 */
export const BASIC_NAMED_SET_IDS: ReadonlySet<string> = new Set([
  '300010', // 招财猫
  '300019', // 火灵
  '300034', // 蚌精
  '300080', // 共潜
  '300079', // 遗念火
  '300057', // 油赤子
  '300012', // 轮入道
]);

/** 全部可组成普通四件套的套装编号集合（不含首领御魂与助势御魂）。 */
export const ALL_NORMAL_SET_IDS: readonly string[] = (() => {
  const excluded = new Set([...suitDirections['首领御魂'], ...suitDirections['助势御魂']]);
  return Object.entries(catalogNames)
    .filter(([, name]) => !excluded.has(name))
    .map(([id]) => id);
})();

/** 板块一五大分组完整 42 项监控定义。 */
export const SPEED_GROUP_ITEMS: readonly SpeedGroupItemDef[] = [
  // 一、基础与功能（14 项）
  { id: 'scatter-1', label: '散件一速', category: 'basic', kind: 'scatter', scatterRank: 1 },
  { id: 'scatter-2', label: '散件二速', category: 'basic', kind: 'scatter', scatterRank: 2 },
  { id: 'scatter-3', label: '散件三速', category: 'basic', kind: 'scatter', scatterRank: 3 },
  { id: 'scatter-4', label: '散件四速', category: 'basic', kind: 'scatter', scatterRank: 4 },
  { id: 'hit-scatter', label: '命中一速', category: 'basic', kind: 'hit_scatter' },
  { id: 'resist-scatter', label: '抵抗一速', category: 'basic', kind: 'resist_scatter' },
  setItem('basic', '300010'), // 招财猫
  setItem('basic', '300019'), // 火灵
  setItem('basic', '300034'), // 蚌精
  setItem('basic', '300080'), // 共潜
  setItem('basic', '300079'), // 遗念火
  setItem('basic', '300057'), // 油赤子
  setItem('basic', '300012'), // 轮入道
  { id: 'other-best-set', label: '其他套装满速', category: 'basic', kind: 'other_best_set' },

  // 二、命中套装（11 项）
  setItem('hit', '300019'), // 火灵
  setItem('hit', '300010'), // 招财猫
  setItem('hit', '300080'), // 共潜
  setItem('hit', '300002'), // 雪幽魂
  setItem('hit', '300015'), // 钟灵
  setItem('hit', '300008'), // 魍魉之匣
  setItem('hit', '300035'), // 魅妖
  setItem('hit', '300079'), // 遗念火
  setItem('hit', '300034'), // 蚌精
  setItem('hit', '300089'), // 元兴寺
  setItem('hit', '300011'), // 反枕

  // 三、抵抗套装（5 项）
  setItem('resist', '300080'), // 共潜
  setItem('resist', '300012'), // 轮入道
  setItem('resist', '300081'), // 恶楼
  setItem('resist', '300023'), // 木魅
  setItem('resist', '300039'), // 返魂香

  // 四、输出套装（8 项）
  setItem('offense', '300026'), // 网切
  setItem('offense', '300022'), // 心眼
  setItem('offense', '300030'), // 破势
  setItem('offense', '300048'), // 狂骨
  setItem('offense', '300083'), // 海月火玉
  setItem('offense', '300031'), // 镇墓兽
  setItem('offense', '300086'), // 隐念
  setItem('offense', '300055'), // 片叶之苇

  // 五、其他套装（4 项）
  setItem('other', '300021'), // 薙魂
  setItem('other', '300009'), // 被服
  setItem('other', '300006'), // 涅槃之火
  setItem('other', '300032'), // 珍珠
];

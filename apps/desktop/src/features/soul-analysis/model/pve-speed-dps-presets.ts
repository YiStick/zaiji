/** @file 定义「速度输出（默认标杆：雪御前）」8 项满暴高速攻×暴伤预设清单与类型契约。 */
import type { PanelStats } from '../../soul-calculator/hero-panels';
import type { PveLoadoutResult } from './pve-types';

/** 雪御前在官网图鉴与裸面板库中的固定编号（SSR，6星40级攻击 3912.8、速度 117、暴击 13%、暴伤 160%）。 */
export const defaultSpeedDpsHeroId = '591';

/** 单个速度输出配装预设项。 */
export interface PveSpeedDpsPreset {
  /** 预设唯一标识。 */
  id: string;
  /** 展示标签（如「针歌 >185速」「片歌 >162速」）。 */
  label: string;
  /** 四件套官方编号。 */
  fourSuitId: string;
  /** 两件套官方编号（固定鬼灵歌伎 300077）。 */
  twoSuitId: string;
  /** 最终总速度严格大于的阈值（不含等于）。 */
  minSpeedExclusive: number;
  /** 产品参考达标线（攻×暴伤）。 */
  qualifiedLine: number;
  /** 产品参考毕业线（攻×暴伤）。 */
  graduatedLine: number;
  /** 场景说明。 */
  note: string;
}

/** 速度输出求解选项。 */
export interface PveSpeedDpsOptions {
  /** 标杆式神编号，默认雪御前（591）。 */
  heroId?: string;
  /** 可选自定义裸面板覆盖。 */
  customBasePanel?: PanelStats | null;
  /** 是否仅限有效固有首领御魂。 */
  validInnateOnly: boolean;
  /** 是否仅限 +15 与六星御魂。 */
  maxLevelOnly: boolean;
  sixStarOnly: boolean;
  /** 单项最大分支预算。 */
  maxBranches?: number;
}

/** 单项速度输出求解结果。 */
export interface PveSpeedDpsItemResult {
  /** 对应预设元数据。 */
  preset: PveSpeedDpsPreset;
  /** 完整 6 件配装、攻×暴伤、总速度与攻击/暴击/暴伤明细。 */
  result: PveLoadoutResult;
}

/** 速度输出模块聚合结果。 */
export interface PveSpeedDpsResult {
  /** 标杆式神编号、名称与六星四十级裸面板。 */
  heroId: string;
  heroName: string;
  basePanel: PanelStats;
  /** 8 项速度输出预设的求解结果。 */
  items: PveSpeedDpsItemResult[];
  /** 求解总耗时（毫秒）。 */
  totalElapsedMs: number;
}

/** 鬼灵歌伎套装编号常量。 */
const guilingGejiSuitId = '300077';

/** 雪御前 8 项高速满暴攻×暴伤预设清单（速度口径均为式神最终总速度严格大于阈值）。 */
export const pveSpeedDpsPresets: readonly PveSpeedDpsPreset[] = [
  {
    id: 'zhenge-185',
    label: '针歌 >185速',
    fourSuitId: '300036',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 185,
    qualifiedLine: 18500,
    graduatedLine: 20500,
    note: '针女4+鬼灵歌伎2，满暴且最终总速度 > 185',
  },
  {
    id: 'piange-162',
    label: '片歌 >162速',
    fourSuitId: '300055',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 162,
    qualifiedLine: 21500,
    graduatedLine: 23500,
    note: '片叶之苇4+鬼灵歌伎2，满暴且最终总速度 > 162',
  },
  {
    id: 'kuangge-158',
    label: '狂歌 >158速',
    fourSuitId: '300048',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 158,
    qualifiedLine: 22000,
    graduatedLine: 24000,
    note: '狂骨4+鬼灵歌伎2，满暴且最终总速度 > 158',
  },
  {
    id: 'zhenge-155',
    label: '针歌 >155速',
    fourSuitId: '300036',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 155,
    qualifiedLine: 22500,
    graduatedLine: 24500,
    note: '针女4+鬼灵歌伎2，满暴且最终总速度 > 155',
  },
  {
    id: 'piange-152',
    label: '片歌 >152速',
    fourSuitId: '300055',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 152,
    qualifiedLine: 23000,
    graduatedLine: 25000,
    note: '片叶之苇4+鬼灵歌伎2，满暴且最终总速度 > 152',
  },
  {
    id: 'yinge-152',
    label: '隐歌 >152速',
    fourSuitId: '300086',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 152,
    qualifiedLine: 23000,
    graduatedLine: 25000,
    note: '隐念4+鬼灵歌伎2，满暴且最终总速度 > 152',
  },
  {
    id: 'piange-135',
    label: '片歌 >135速',
    fourSuitId: '300055',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 135,
    qualifiedLine: 25000,
    graduatedLine: 27000,
    note: '片叶之苇4+鬼灵歌伎2，满暴且最终总速度 > 135',
  },
  {
    id: 'haige-135',
    label: '海歌 >135速',
    fourSuitId: '300083',
    twoSuitId: guilingGejiSuitId,
    minSpeedExclusive: 135,
    qualifiedLine: 25000,
    graduatedLine: 27000,
    note: '海月火玉4+鬼灵歌伎2，满暴且最终总速度 > 135',
  },
];

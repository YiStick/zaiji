/** @file 定义 13 套主流 PVE 输出四件套与 4+3 两件套列，并重导出 6 位标杆输出式神模板。 */
import type { PveOutputSuitPreset, PveTwoPieceColumn } from './pve-types';

export {
  defaultPveBenchmarkHeroId,
  findBenchmarkHero,
  pveBenchmarkHeroes,
} from './pve-benchmark-heroes';

/** 13 套主流 PVE 输出四件套（按 suitId 绑定，规范使用官方目录名称「片叶之苇」）。 */
export const pveOutputSuitPresets: readonly PveOutputSuitPreset[] = [
  { suitId: '300048', name: '狂骨', shortName: '狂骨', tier: 'T0', note: '满火高额增伤，通用首选' },
  {
    suitId: '300086',
    name: '隐念',
    shortName: '隐念',
    tier: 'T0',
    note: '多段与高频出手核心增伤',
  },
  {
    suitId: '300055',
    name: '片叶之苇',
    shortName: '片叶',
    tier: 'T0',
    note: '官方目录规范名，满血高增伤',
  },
  {
    suitId: '300083',
    name: '海月火玉',
    shortName: '海月',
    tier: 'T0',
    note: '耗火增伤，适合短线爆发',
  },
  { suitId: '300030', name: '破势', shortName: '破势', tier: 'T0', note: '高血线压血爆发主力' },
  { suitId: '300022', name: '心眼', shortName: '心眼', tier: 'T0', note: '残血收尾主力四件套' },
  { suitId: '300036', name: '针女', shortName: '针女', tier: 'T1', note: '高段数白字输出常用套' },
  {
    suitId: '300031',
    name: '镇墓兽',
    shortName: '镇墓',
    tier: 'T1',
    note: '低血量暴伤增幅特化套',
  },
  {
    suitId: '300074',
    name: '兵主部',
    shortName: '兵主',
    tier: 'T1',
    note: '长线叠层无视防御特化',
  },
  { suitId: '300026', name: '网切', shortName: '网切', tier: 'T1', note: '暴击概率穿防稳定补伤' },
  {
    suitId: '300029',
    name: '伤魂鸟',
    shortName: '伤魂',
    tier: 'T1',
    note: '阵亡叠加攻击与回复特化',
  },
  { suitId: '300020', name: '鸣屋', shortName: '鸣屋', tier: 'T2', note: '配合控制增伤的场景补充' },
  {
    suitId: '300075',
    name: '青女房',
    shortName: '青女',
    tier: 'T2',
    note: '冰封容错与特定副本补充',
  },
];

/** 输出矩阵横向两件套列：默认 4 列经典首领 + 3 列可展开彼世首领与纯散件。 */
export const pveTwoPieceColumns: readonly PveTwoPieceColumn[] = [
  {
    id: 'tuzhizhu',
    suitId: '300050',
    name: '土蜘蛛',
    shortName: '土蜘蛛',
    kind: 'boss',
    isDefault: true,
    note: '经典首领两件套，间接伤害与减速',
  },
  {
    id: 'huangkulou',
    suitId: '300052',
    name: '荒骷髅',
    shortName: '荒骷髅',
    kind: 'boss',
    isDefault: true,
    note: '经典首领两件套，对怪物直接增伤',
  },
  {
    id: 'guilinggeji',
    suitId: '300077',
    name: '鬼灵歌伎',
    shortName: '歌伎',
    kind: 'boss',
    isDefault: true,
    note: '经典首领两件套，多段附加白字',
  },
  {
    id: 'dizhennian',
    suitId: '300053',
    name: '地震鲶',
    shortName: '地震鲶',
    kind: 'boss',
    isDefault: true,
    note: '经典首领两件套，长线减伤与增伤',
  },
  {
    id: 'tianyuyuzhan',
    suitId: '300095',
    name: '天羽羽斩',
    shortName: '羽斩',
    kind: 'boss',
    isDefault: false,
    note: '彼世首领两件套，开局无视防御',
  },
  {
    id: 'bazhijing',
    suitId: '300094',
    name: '八咫镜',
    shortName: '八咫镜',
    kind: 'boss',
    isDefault: false,
    note: '彼世首领两件套，光灼增伤爆发',
  },
  {
    id: 'scatter',
    suitId: null,
    name: '纯散件',
    shortName: '纯散件',
    kind: 'scatter',
    isDefault: false,
    note: '不限定两件套种类，检验四件套本体上限',
  },
];

/**
 * 按是否展开彼世首领与散件返回本次矩阵的两件套列清单。
 * @param includeExtendedColumns 是否包含天羽羽斩、八咫镜与纯散件列。
 * @returns 待计算的两件套列数组。
 */
export function getActiveTwoPieceColumns(includeExtendedColumns: boolean): PveTwoPieceColumn[] {
  return includeExtendedColumns
    ? [...pveTwoPieceColumns]
    : pveTwoPieceColumns.filter((column) => column.isDefault);
}

/** @file 国服御魂副本常规掉落资料。套装编号引用本地目录，依据见 docs/养成日历数据说明.md。 */
import type soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { CalendarWeekday } from './calendar-week';

/** 游戏御魂套装编号，取值必须在当前本地套装目录内。 */
type SoulSetId = keyof typeof soulCatalog;

/** 日历并排展示的四类副本及稳定标识。 */
export const soulDungeons = [
  { value: 'orochi', label: '八岐大蛇' },
  { value: 'yeyuanhu', label: '业原火' },
  { value: 'sea', label: '永生之海' },
  { value: 'solar', label: '日轮之陨' },
] as const;

/** 查询掉落时使用的副本标识。 */
type SoulDungeonId = (typeof soulDungeons)[number]['value'];

/** 一张卡显示同一层数或模式的基础、额外或专属掉落。 */
export interface SoulDropGroup {
  /** 层数、难度或轮换名称。 */
  readonly title: string;
  /** 同一副本内该组的掉落类别。 */
  readonly kind: string;
  /** 当日可展示的套装。周末开放常规池时可只列当日额外套装。 */
  readonly suitIds: readonly SoulSetId[];
  /** 周末扩大掉落池等规则补充。 */
  readonly note?: string;
}

/** 一周七天各自可列出的套装，允许不同星期共用同一批套装。 */
type WeeklySouls = Readonly<Record<CalendarWeekday, readonly SoulSetId[]>>;

/** 游戏日历列出的周末基础套装；十层及以上还有各自的常规池。 */
const baseWeekend: readonly SoulSetId[] = ['300015', '300012', '300034', '300019'];
/** 八岐大蛇的基础掉落：雪幽魂等按星期轮换。 */
const baseSouls: WeeklySouls = {
  mon: ['300002', '300020', '300026', '300003'],
  tue: ['300006', '300010', '300018', '300007'],
  wed: ['300008', '300009', '300027', '300035'],
  thu: ['300011', '300022', '300024', '300036'],
  fri: ['300013', '300014', '300015', '300030'],
  sat: baseWeekend,
  sun: baseWeekend,
};

/** 周末 1–9 层同时掉落要石、见谛道、空蝉和五种平日助势御魂。 */
const aidWeekend: readonly SoulSetId[] = [
  '300101',
  '300106',
  '300107',
  '300103',
  '300105',
  '300102',
  '300104',
  '300100',
];
/** 助势御魂仅在八岐大蛇 1–9 层加入原有掉落池。 */
const aidSouls: WeeklySouls = {
  mon: ['300103'],
  tue: ['300105'],
  wed: ['300102'],
  thu: ['300104'],
  fri: ['300100'],
  sat: aidWeekend,
  sun: aidWeekend,
};

/** 悲鸣的平日额外掉落；周末直接显示常规池规则。 */
const sorrowSouls: WeeklySouls = {
  mon: ['300034'],
  tue: ['300049'],
  wed: ['300012'],
  thu: ['300004'],
  fri: ['300048'],
  sat: [],
  sun: [],
};

/** 神罚周末专属池加入火之车，另保留平日五种专属。 */
const divineWeekend: readonly SoulSetId[] = [
  '300085',
  '300089',
  '300087',
  '300090',
  '300086',
  '300088',
];
/** 神罚额外的专属轮换，与悲鸣的额外套装组合显示。 */
const divineSouls: WeeklySouls = {
  mon: ['300089'],
  tue: ['300087'],
  wed: ['300090'],
  thu: ['300086'],
  fri: ['300088'],
  sat: divineWeekend,
  sun: divineWeekend,
};

/** 虚无周末专属池加入夜啼石，另保留平日五种专属。 */
const voidWeekend: readonly SoulSetId[] = [
  '300058',
  '300056',
  '300059',
  '300055',
  '300060',
  '300057',
];
/** 虚无额外的专属轮换，以悲鸣为基础。 */
const voidSouls: WeeklySouls = {
  mon: ['300056'],
  tue: ['300059'],
  wed: ['300055'],
  thu: ['300060'],
  fri: ['300057'],
  sat: voidWeekend,
  sun: voidWeekend,
};

/** 永生之海周日开放六种专属，周六仍有独立轮换。 */
const seaSouls: WeeklySouls = {
  mon: ['300079', '300080'],
  tue: ['300081', '300082'],
  wed: ['300083', '300084'],
  thu: ['300079', '300082'],
  fri: ['300083', '300080'],
  sat: ['300081', '300084'],
  sun: ['300079', '300080', '300081', '300082', '300083', '300084'],
};

/** 查询该副本当天的常规掉落。@param dungeon 副本标识。@param weekday 北京星期。@returns 按层数或模式分组的套装及掉落规则。 */
export function soulDropGroups(
  dungeon: SoulDungeonId,
  weekday: CalendarWeekday,
): readonly SoulDropGroup[] {
  switch (dungeon) {
    case 'orochi':
      return orochiDropGroups(weekday);
    case 'yeyuanhu':
      return [
        { title: '贪、嗔、痴之阵', kind: '固定专属', suitIds: ['300023', '300021', '300039'] },
        { title: '随星期轮换', kind: '基础掉落', suitIds: baseSouls[weekday] },
      ];
    case 'sea':
      return [
        { title: '1–4 层', kind: '专属掉落', suitIds: seaSouls[weekday] },
        { title: '随星期轮换', kind: '基础掉落', suitIds: baseSouls[weekday] },
      ];
    case 'solar':
      return [
        { title: '1–3 层', kind: '固定专属', suitIds: ['300073', '300074', '300075', '300076'] },
        { title: '日蚀', kind: '固定专属', suitIds: ['300092', '300093'] },
      ];
  }
}

/** 分别列出各层额外掉落。@param weekday 北京星期。@returns 基础、助势和三个高阶副本的分组。 */
function orochiDropGroups(weekday: CalendarWeekday): readonly SoulDropGroup[] {
  /** weekend 决定是否显示较广的常规池规则，sorrow 是同日继承的悲鸣额外套装。 */
  const weekend = weekday === 'sat' || weekday === 'sun';
  const sorrow = sorrowSouls[weekday];
  return [
    {
      title: '1–10 层',
      kind: '基础掉落',
      suitIds: baseSouls[weekday],
      note: weekend ? '十层及以上开放各自的常规全池。' : undefined,
    },
    { title: '1–9 层', kind: '额外助势', suitIds: aidSouls[weekday] },
    {
      title: '悲鸣',
      kind: '额外掉落',
      suitIds: sorrow,
      note: weekend ? '开放悲鸣的常规全池。' : undefined,
    },
    {
      title: '神罚',
      kind: '额外掉落',
      suitIds: [...divineSouls[weekday], ...sorrow],
      note: weekend ? '另含悲鸣的常规掉落。' : undefined,
    },
    {
      title: '虚无',
      kind: '额外掉落',
      suitIds: [...voidSouls[weekday], ...sorrow],
      note: weekend ? '另含悲鸣的常规掉落。' : undefined,
    },
  ];
}

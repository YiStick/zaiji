/** @file 提供全量 78 套御魂图标目录、属性中文映射及号位合法主属性白名单。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { suitDirections } from '../../../shared/catalog/soul-directions';

/** 单个御魂套装的目录元数据。 */
export interface SoulSetOption {
  suitId: string;
  name: string;
  category: 'ordinary' | 'boss' | 'assist';
  direction: string;
  icon: string;
}

/** 属性键值与中文标签项。 */
export interface SoulAttrOption {
  readonly key: string;
  readonly label: string;
}

/** 8 项有效比例/功能副属性选项。 */
export const SOUL_EFFECTIVE_ATTR_OPTIONS: readonly SoulAttrOption[] = [
  { key: 'speedAdditionVal', label: '速度' },
  { key: 'critRateAdditionVal', label: '暴击' },
  { key: 'critPowerAdditionVal', label: '暴击伤害' },
  { key: 'attackAdditionRate', label: '攻击加成' },
  { key: 'maxHpAdditionRate', label: '生命加成' },
  { key: 'defenseAdditionRate', label: '防御加成' },
  { key: 'debuffEnhance', label: '效果命中' },
  { key: 'debuffResist', label: '效果抵抗' },
];

/** 8 项有效比例/功能属性键集合。 */
export const SOUL_EFFECTIVE_ATTR_SET: ReadonlySet<string> = new Set(
  SOUL_EFFECTIVE_ATTR_OPTIONS.map((item) => item.key),
);

/** 全部 11 项主/副属性中文映射。 */
export const SOUL_ATTR_LABELS: Readonly<Record<string, string>> = {
  attackAdditionVal: '固定攻击',
  attackAdditionRate: '攻击加成',
  defenseAdditionVal: '固定防御',
  defenseAdditionRate: '防御加成',
  maxHpAdditionVal: '固定生命',
  maxHpAdditionRate: '生命加成',
  speedAdditionVal: '速度',
  critRateAdditionVal: '暴击',
  critPowerAdditionVal: '暴击伤害',
  debuffEnhance: '效果命中',
  debuffResist: '效果抵抗',
};

/** 6 种首领固有属性选项。 */
export const SOUL_INNATE_STAT_OPTIONS: readonly SoulAttrOption[] = [
  { key: 'attackAdditionRate', label: '攻击加成 +8%' },
  { key: 'maxHpAdditionRate', label: '生命加成 +8%' },
  { key: 'defenseAdditionRate', label: '防御加成 +16%' },
  { key: 'critRateAdditionVal', label: '暴击 +8%' },
  { key: 'debuffEnhance', label: '效果命中 +8%' },
  { key: 'debuffResist', label: '效果抵抗 +8%' },
];

/** 1–6 号位合法主属性白名单。 */
export const SOUL_SLOT_MAIN_OPTIONS: Readonly<Record<number, readonly string[]>> = {
  1: ['attackAdditionVal'],
  2: ['speedAdditionVal', 'attackAdditionRate', 'maxHpAdditionRate', 'defenseAdditionRate'],
  3: ['defenseAdditionVal'],
  4: [
    'attackAdditionRate',
    'maxHpAdditionRate',
    'defenseAdditionRate',
    'debuffEnhance',
    'debuffResist',
  ],
  5: ['maxHpAdditionVal'],
  6: [
    'critRateAdditionVal',
    'critPowerAdditionVal',
    'attackAdditionRate',
    'maxHpAdditionRate',
    'defenseAdditionRate',
  ],
};

const nameToSuitId = new Map(Object.entries(soulCatalog).map(([id, name]) => [name, id]));

function buildSoulSetGroups(): Readonly<
  Record<'ordinary' | 'boss' | 'assist', readonly SoulSetOption[]>
> {
  const out: Record<'ordinary' | 'boss' | 'assist', SoulSetOption[]> = {
    ordinary: [],
    boss: [],
    assist: [],
  };
  for (const [direction, names] of Object.entries(suitDirections)) {
    const category =
      direction === '首领御魂' ? 'boss' : direction === '助势御魂' ? 'assist' : 'ordinary';
    for (const name of names) {
      const suitId = nameToSuitId.get(name) ?? '';
      if (suitId)
        out[category].push({
          suitId,
          name,
          category,
          direction,
          icon: `/assets/souls/${suitId}.png`,
        });
    }
  }
  return out;
}

/** 全量 78 套御魂图标分组数据（普通 57 / 首领 13 / 助势 8）。 */
export const SOUL_ALL_SET_GROUPS = buildSoulSetGroups();

/** 全部 78 套御魂名称集合。 */
export const ALL_SOUL_SET_NAMES: ReadonlySet<string> = new Set(Object.values(soulCatalog));

/** 13 套首领御魂名称集合（同款冗余键需附加固有属性）。 */
export const BOSS_SOUL_SET_NAMES: ReadonlySet<string> = new Set(suitDirections['首领御魂']);

/**
 * @file 提供阵容配置、槽位、档位与文档的默认构造工厂函数。
 */
import type {
  LineupDocument,
  LineupVariant,
  OnmyojiSlotConfig,
  ShikigamiSlotConfig,
  SlotSoulRequirement,
} from './lineup-types';

/** 创建默认御魂配装条件。@returns 可直接编辑的空白御魂配置。 */
export function createDefaultSoulRequirement(): SlotSoulRequirement {
  return {
    enabled: true,
    pattern: '4+2',
    mainSetId: null,
    subSetId: null,
    twoPieceEffect: null,
    thirdSetId: null,
    main2: ['attackRate'],
    main4: ['attackRate'],
    main6: ['crit', 'critDamage'],
    metricId: 1,
    targetScore: null,
    highestStat: null,
    bounds: [],
    extra: {},
    sixStarOnly: true,
    maxLevelOnly: true,
    unequippedOnly: false,
    excludeOccupied: false,
  };
}

/** 创建默认式神槽位。@param index 槽位序号（1~5）。@returns 默认式神配置。 */
export function createEmptyShikigamiSlot(index: number): ShikigamiSlotConfig {
  return {
    id: `slot-${index}`,
    heroId: null,
    alias: '1号机',
    star: 6,
    level: 40,
    awake: true,
    skills: [5, 5, 5],
    aiSkill: 'auto',
    soul: createDefaultSoulRequirement(),
    substitutes: [],
    note: '',
  };
}

/** 创建默认晴明阴阳师槽位。@returns 默认晴明与镇墓兽配置。 */
export function createDefaultOnmyojiSlot(): OnmyojiSlotConfig {
  return {
    roleId: 10,
    star: 2,
    level: 60,
    skillIds: [1008, 1005],
    skillLevels: { 1008: 5, 1005: 5 },
    aiSkill: 'auto',
    hunlingId: 100,
    hunlingShiny: false,
    hunlingMarks: [8, 5],
    speed: 128,
    note: '',
  };
}

/** 创建空白配置档位。@param id 档位标识。@param name 档位名称。@returns 含 5 式神+1 阴阳师的档位。 */
export function createEmptyVariant(id: string, name = '默认配置'): LineupVariant {
  return {
    id,
    name,
    tag: '自定义',
    officialLongCode: '',
    officialShortCode: '',
    preferredCopyTrack: 'long',
    onmyoji: createDefaultOnmyojiSlot(),
    slots: [1, 2, 3, 4, 5].map((index) => createEmptyShikigamiSlot(index)),
    relations: [],
    flowSteps: [],
    taPreservedMeta: null,
  };
}

/** 创建全新空白阵容文档。@param id 文档标识。@param title 标题。@returns 完整阵容文档。 */
export function createEmptyLineupDocument(id: string, title = '新建阵容方案'): LineupDocument {
  const now = new Date().toISOString();
  const variant = createEmptyVariant(`${id}-v1`, '标准配置');
  return {
    id,
    title,
    category: 'souls',
    difficulty: 3,
    author: '本地自建',
    summary: '',
    starred: false,
    createdAt: now,
    updatedAt: now,
    activeVariantId: variant.id,
    variants: [variant],
  };
}

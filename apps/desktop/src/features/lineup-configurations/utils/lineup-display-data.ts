/**
 * @file 阵容配置界面使用的静态图鉴辅助字典、稀有度页签及阴阳师技能预设表。
 */
import collaborations from '../../../shared/catalog/data/collaborations.json';
import contractSpirits from '../../../shared/catalog/data/contract-spirits.json';
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import type { AiSkillPolicy, SoulPatternMode } from '../model/lineup-types';

/** 联动式神编号集合。 */
export const COLLAB_HERO_IDS: ReadonlySet<string> = new Set(Object.keys(collaborations));

/** 首领两件套御魂编号集合（用于选择器分组与首领模式筛选）。 */
export const BOSS_SOUL_IDS: ReadonlySet<string> = new Set([
  '300050',
  '300051',
  '300052',
  '300053',
  '300054',
  '300077',
  '300081',
  '300082',
  '300084',
  '300085',
  '300087',
  '300088',
  '300089',
]);

/** 稀有度页签列表（对齐图鉴筛选）。 */
export const SHIKIGAMI_RARITY_TABS = [
  '全部',
  'UR',
  'SP',
  'SSR',
  'SR',
  'R',
  'N',
  '联动',
  '呱太',
] as const;

/** 行动策略（技能锁）全量标签表（含 s4 用于兼容历史/UR 联结技格式化）。 */
export const AI_SKILL_CHOICES: ReadonlyArray<{
  readonly value: AiSkillPolicy;
  readonly label: string;
}> = [
  { value: 'auto', label: '妖术' },
  { value: 's1', label: '锁普攻' },
  { value: 's2', label: '锁二' },
  { value: 's3', label: '锁三' },
  { value: 's4', label: '锁四' },
];

/** 未选式神或无图鉴技能资料时的通用行动锁回退项（不含无根据的锁四）。 */
export const FALLBACK_AI_SKILL_CHOICES: ReadonlyArray<{
  readonly value: AiSkillPolicy;
  readonly label: string;
}> = AI_SKILL_CHOICES.slice(0, 4);

/** 御魂套装结构模式选项。 */
export const SOUL_PATTERN_CHOICES: ReadonlyArray<{
  readonly value: SoulPatternMode;
  readonly label: string;
}> = [
  { value: '4+2', label: '4+2 指定' },
  { value: '4+effect', label: '4+属性2' },
  { value: 'boss2', label: '首领2+散' },
  { value: '2+2+2', label: '2+2+2' },
  { value: 'broken', label: '纯散件' },
  { value: 'none', label: '无要求' },
];

/** 阴阳师/英杰常用技能预设字典。 */
export const ROLE_SKILL_PRESETS: Readonly<
  Record<number, ReadonlyArray<{ readonly id: number; readonly name: string }>>
> = {
  10: [
    { id: 1008, name: '言灵·星' },
    { id: 1005, name: '符咒·灭' },
    { id: 1003, name: '言灵·守' },
    { id: 1006, name: '符咒·生' },
    { id: 1002, name: '言灵·缚' },
  ],
  11: [
    { id: 1011, name: '通灵·疾风' },
    { id: 1015, name: '召唤·续命' },
    { id: 1013, name: '召唤·炼狱' },
    { id: 1014, name: '召唤·伞' },
  ],
  13: [
    { id: 1020, name: '秘术·豹眼' },
    { id: 1019, name: '诛邪箭' },
    { id: 1021, name: '秘术·影分身' },
    { id: 1018, name: '多重箭' },
  ],
  12: [
    { id: 1027, name: '预知' },
    { id: 1026, name: '星之咒' },
    { id: 1028, name: '星陨' },
    { id: 1029, name: '占卜之印' },
  ],
  15: [
    { id: 1035, name: '天下布武' },
    { id: 1034, name: '天诛八华斩' },
    { id: 1036, name: '鬼神之策' },
    { id: 1037, name: '血之契' },
  ],
  16: [
    { id: 1042, name: '咏叹巧韵' },
    { id: 1043, name: '琴月齐鸣' },
    { id: 1044, name: '破阵奏曲' },
    { id: 1046, name: '余音入梦' },
  ],
};

/** 契灵及术印静态目录。 */
export const CONTRACT_SPIRIT_MAP: Readonly<Record<string, { name: string; desc: string }>> =
  contractSpirits;

/** 御魂编号到名称的静态目录。 */
export const SOUL_NAME_MAP: Readonly<Record<string, string>> = soulCatalog;

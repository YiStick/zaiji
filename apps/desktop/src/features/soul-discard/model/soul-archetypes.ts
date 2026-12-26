/** @file 定义 14 大式神有效属性流派词典（A1–A14），并转发号位模板。 */
import type { SlotMainPair, SoulArchetypeCode } from './rule-preset-types';
import { buildA14FallbackGroups, SLOT_PRESETS, STAT } from './soul-archetype-slots';

export { buildA14FallbackGroups, SLOT_PRESETS, STAT };

/** 单个式神流派词典定义，供 78 套规则展开与「按式神流派」视图展示。 */
export interface SoulArchetypeDef {
  readonly code: SoulArchetypeCode;
  readonly name: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly defaultHeroes: readonly string[];
  readonly coreSubstats: readonly string[];
  readonly generalSubstats: readonly string[];
  readonly defaultSlotMainPairs: readonly SlotMainPair[];
  readonly extremeSingleAttr: boolean;
}

const mkDef = (
  code: SoulArchetypeCode,
  name: string,
  shortLabel: string,
  description: string,
  defaultHeroes: readonly string[],
  coreSubstats: readonly string[],
  generalSubstats: readonly string[],
  defaultSlotMainPairs: readonly SlotMainPair[],
  extremeSingleAttr = false,
): SoulArchetypeDef => ({
  code,
  name,
  shortLabel,
  description,
  defaultHeroes,
  coreSubstats,
  generalSubstats,
  defaultSlotMainPairs,
  extremeSingleAttr,
});

/** 14 大未强化/满级有效属性式神流派权威词典。 */
export const SOUL_ARCHETYPES: readonly SoulArchetypeDef[] = [
  mkDef(
    'A1',
    '攻暴输出',
    'A1 攻暴输出',
    '常规主力输出，看暴击/暴伤/攻/速，排除命/抗/生/防。',
    ['须佐之男', '阿修罗', '天照', '烬天玉藻前', 'SP大蛇'],
    [STAT.CRIT, STAT.CDMG],
    [STAT.ATK, STAT.SPD],
    SLOT_PRESETS.a1,
  ),
  mkDef(
    'A2',
    '攻暴命中输出',
    'A2 攻暴命中',
    '兼具控制或增伤命中的输出，看暴/暴伤/攻/命/速。',
    ['孔雀明王', '丑时之女', '清姬', '言灵'],
    [STAT.CRIT, STAT.CDMG, STAT.HIT],
    [STAT.ATK, STAT.SPD],
    SLOT_PRESETS.a2,
  ),
  mkDef(
    'A3',
    '纯暴伤（不需暴击）',
    'A3 纯暴伤',
    '爆伤增益或非暴击输出，看暴伤/攻/生/速。',
    ['因幡辉夜姬', '季', '寻香行', '歌留多'],
    [STAT.CDMG],
    [STAT.ATK, STAT.HP, STAT.SPD],
    SLOT_PRESETS.a3,
  ),
  mkDef(
    'A4',
    '生暴半肉 / 治疗护盾',
    'A4 生暴治盾',
    '生命输出、半肉双暴与生暴治疗护盾（治疗/护盾吃暴击与暴伤），严禁命/抗混入。',
    ['不知火', 'SP大岳丸', '缘结神', '桃花妖', '日和坊'],
    [STAT.CRIT, STAT.CDMG, STAT.HP],
    [STAT.SPD, STAT.ATK],
    SLOT_PRESETS.a4Main,
  ),
  mkDef(
    'A5',
    '防暴输出 / 护盾治疗',
    'A5 防暴护盾',
    '防御倍率输出与防暴护盾治疗（护盾/治疗吃暴击与暴伤），看暴/暴伤/防/速，排除命/抗。',
    ['泷', '人面树', '兵俑', 'SP一目连'],
    [STAT.CRIT, STAT.CDMG, STAT.DEF],
    [STAT.SPD],
    SLOT_PRESETS.a5Main,
  ),
  mkDef(
    'A6',
    '暴抗反手输出',
    'A6 暴抗反手',
    '斗技后手反击与免死输出，看暴/暴伤/抗/攻/生/速。',
    ['吸血姬', 'SP荒', '雪女', '御馔津'],
    [STAT.CRIT, STAT.CDMG, STAT.RES],
    [STAT.ATK, STAT.HP, STAT.SPD],
    SLOT_PRESETS.a6,
  ),
  mkDef(
    'A7',
    '纯攻增益 / 供火',
    'A7 纯攻增益',
    '按攻击提供增益或协战的功能位，仅看攻击加成与速度。',
    ['食灵', '帝释天', '千姬', 'SP追月', '鸦天狗'],
    [STAT.ATK],
    [STAT.SPD],
    SLOT_PRESETS.a7,
  ),
  mkDef(
    'A8',
    '纯防增益 / 护盾',
    'A8 纯防增益',
    '按初始防御增攻或开盾，看防御加成/速度/抵抗。',
    ['不见岳', '入内雀', '禅心云外镜', 'SP一目连'],
    [STAT.DEF],
    [STAT.SPD, STAT.RES],
    SLOT_PRESETS.a8,
  ),
  mkDef(
    'A9',
    '速命控制 / 双命中',
    'A9 速命控制',
    '控制位，4号命中必含副命中有效，兼顾速度/生防。',
    ['SP阎魔', '帝释天', '孟婆', '清姬', '缚骨清姬'],
    [STAT.SPD, STAT.HIT],
    [STAT.HP, STAT.DEF],
    SLOT_PRESETS.a9,
  ),
  mkDef(
    'A10',
    '速抗驱散 / 双抵抗',
    'A10 速抗驱散',
    '后手驱散与反控，4号抵抗必含副抵抗有效，兼顾速/生防。',
    ['禅心云外镜', '云外镜', '鬼王酒吞', '匣中少女'],
    [STAT.SPD, STAT.RES],
    [STAT.HP, STAT.DEF],
    SLOT_PRESETS.a10,
  ),
  mkDef(
    'A11',
    '生防生存 / 功能辅助',
    'A11 生防辅助',
    '纯肉生存、抵抗挡刀与非爆伤功能辅，看速/生/防/暴/抗；吃双暴的治疗与护盾见 A4/A5/A1。',
    ['白藏主', '千姬', '缘结神', '椒图', '花鸟卷'],
    [STAT.SPD, STAT.HP, STAT.DEF],
    [STAT.CRIT, STAT.RES],
    SLOT_PRESETS.a11,
  ),
  mkDef(
    'A12',
    '高暴 / 超百暴特例',
    'A12 超百暴',
    '需要初始高暴或超120%暴击的特殊机制流派。',
    ['苍风一目连', '判官', '鬼使黑'],
    [STAT.CRIT, STAT.CDMG],
    [STAT.ATK, STAT.HP, STAT.SPD],
    SLOT_PRESETS.a12,
  ),
  mkDef(
    'A13',
    '极速 / 一速散件',
    'A13 极速散件',
    '全号位一速招财/火灵/散件拉条，仅看单条速度极限强化。',
    ['镰鼬', '面灵气', 'SP面灵气', '阎魔', '妖琴师'],
    [STAT.SPD],
    [],
    SLOT_PRESETS.all,
    true,
  ),
  mkDef(
    'A14',
    '同主属性双叠兜底',
    'A14 同主属性双叠',
    'L3 跨套兜底：确保任意 2/4/6 同主属性副词条及全号位速度强化永不误标为歪。',
    ['命中尾', '抵抗尾', '极攻/极防/极生散件'],
    [],
    [STAT.SPD],
    [],
  ),
];

/** 按流派代码快速检索的只读字典。 */
export const SOUL_ARCHETYPE_MAP: Readonly<Record<SoulArchetypeCode, SoulArchetypeDef>> =
  Object.fromEntries(SOUL_ARCHETYPES.map((item) => [item.code, item])) as Record<
    SoulArchetypeCode,
    SoulArchetypeDef
  >;

/** @file 定义 13 套首领御魂（含推荐固有属性与生暴/防暴覆盖）并汇总 8 套助势御魂规则。 */
import { SLOT_PRESETS, STAT } from './soul-archetype-slots';
import { buildSetGroup, type SetArchetypeSpec } from './soul-set-builder';
import { buildAssistSetRuleGroups } from './soul-set-rules-assist';
import type { SoulRuleGroup } from './rule-preset-types';

const r = (
  code: SetArchetypeSpec['code'],
  tier: SetArchetypeSpec['tier'],
  heroes: readonly string[],
  innateStats: readonly string[],
  extra?: Partial<SetArchetypeSpec>,
): SetArchetypeSpec => ({ code, tier, heroes, innateStats, ...extra });

const INN_DPS = [STAT.ATK, STAT.CRIT, STAT.HP, STAT.HIT];
const INN_SUP = [STAT.HP, STAT.DEF, STAT.RES, STAT.ATK, STAT.CRIT];
const INN_HEAL_SHIELD = [STAT.HP, STAT.CRIT, STAT.DEF, STAT.ATK];
const INN_DEF_CRIT = [STAT.DEF, STAT.CRIT, STAT.HP, STAT.ATK];
const BOSS_A4 = r('A4', 'L2', ['生暴半肉', 'SP大岳丸'], INN_DPS, { pairs: SLOT_PRESETS.a4Main });
const BOSS_A5 = r('A5', 'L2', ['泷', '人面树', '防暴护盾'], INN_DEF_CRIT, {
  pairs: SLOT_PRESETS.a5Main,
});
/** 治疗与护盾向首领御魂共用生暴双暴规格（覆盖 1/3/5、2速/2/4/6生、6暴/暴伤，不含攻击加成）。 */
const BOSS_HEAL_A4 = (heroes: readonly string[], innateStats = INN_HEAL_SHIELD): SetArchetypeSpec =>
  r('A4', 'L2', heroes, innateStats, { pairs: SLOT_PRESETS.a4Full, general: [STAT.SPD] });

/** 4.8 首领御魂（13 套，含推荐固有属性）。 */
const BOSS_SET_SPECS: Readonly<Record<string, readonly SetArchetypeSpec[]>> = {
  荒骷髅: [
    r('A1', 'L1', ['全主力PVE输出'], INN_DPS),
    r('A2', 'L1', ['丑时之女', '孔雀明王'], INN_DPS),
    r('A3', 'L2', ['季', '因幡辉夜姬'], INN_DPS),
    BOSS_A4,
    BOSS_A5,
    r('A7', 'L2', ['食灵', '帝释天'], [STAT.ATK, STAT.HP]),
  ],
  鬼灵歌伎: [
    r('A1', 'L1', ['多段PVE输出', '烬天玉藻前'], INN_DPS),
    r('A2', 'L1', ['清姬', '伊邪那美'], INN_DPS),
    r('A3', 'L2', ['季', '寻香行'], INN_DPS),
    BOSS_A4,
    BOSS_A5,
    r('A7', 'L2', ['食灵', '纯攻歌伎'], [STAT.ATK, STAT.HP]),
  ],
  土蜘蛛: [
    r(
      'A1',
      'L1',
      ['紧那罗', 'SP大蛇', '长线输出'],
      [STAT.ATK, STAT.CRIT, STAT.HIT, STAT.HP, STAT.DEF],
    ),
    r('A2', 'L1', ['清姬', '丑时之女'], [STAT.ATK, STAT.CRIT, STAT.HIT, STAT.HP]),
    BOSS_A4,
    BOSS_A5,
    r('A9', 'L2', ['清姬', '减速控制'], [STAT.HIT, STAT.HP, STAT.DEF]),
    r('A7', 'L2', ['纯攻土蜘蛛'], [STAT.ATK, STAT.HP]),
  ],
  蜃气楼: [
    r('A11', 'L1', ['逢魔免控辅助'], INN_SUP),
    r('A10', 'L1', ['速抗免控'], [STAT.HP, STAT.DEF, STAT.RES]),
    r('A8', 'L2', ['不见岳', '纯防免控'], [STAT.DEF, STAT.HP, STAT.RES]),
    r('A1', 'L2', ['防断输出', '攻暴治疗'], [STAT.ATK, STAT.CRIT, STAT.HP]),
    BOSS_HEAL_A4(['缘结神', '日和坊', '匣中少女', '免控治疗护盾']),
    BOSS_A5,
    r('A7', 'L2', ['纯攻辅助'], [STAT.ATK, STAT.HP]),
  ],
  地震鲶: [
    r('A11', 'L1', ['长线减伤治疗辅助'], [STAT.HP, STAT.DEF, STAT.ATK, STAT.CRIT]),
    r('A8', 'L1', ['不见岳', '纯防减伤'], [STAT.DEF, STAT.HP]),
    r('A1', 'L2', ['长线防暴毙输出'], [STAT.ATK, STAT.CRIT, STAT.HP]),
    BOSS_HEAL_A4(['缘结神', '日和坊', '生暴续航治疗']),
    BOSS_A5,
  ],
  胧车: [
    r('A11', 'L1', ['追月神', '千姬', '缘结神'], INN_SUP),
    r('A10', 'L1', ['受击拉条速抗'], [STAT.HP, STAT.DEF, STAT.RES]),
    r('A9', 'L2', ['速命自拉条控'], [STAT.HIT, STAT.HP, STAT.DEF], {
      pairs: SLOT_PRESETS.a9SpdHit,
    }),
    BOSS_HEAL_A4(['缘结神', '花鸟卷', '生暴治疗护盾']),
    BOSS_A5,
    r('A7', 'L2', ['纯攻胧车'], [STAT.ATK, STAT.HP]),
    r('A1', 'L2', ['自拉条输出'], [STAT.ATK, STAT.CRIT, STAT.HP]),
  ],
  夜荒魂: [
    r('A9', 'L1', ['清姬', '伊邪那美', '控怪叠速'], [STAT.HIT, STAT.CRIT, STAT.ATK, STAT.HP]),
    r('A2', 'L1', ['孔雀明王', '控制输出'], [STAT.HIT, STAT.CRIT, STAT.ATK, STAT.HP]),
    r('A1', 'L2', ['输出夜荒魂'], [STAT.ATK, STAT.CRIT]),
  ],
  八咫镜: [
    r('A1', 'L1', ['彼世光灼输出'], INN_DPS),
    r('A2', 'L2', ['光灼命中输出'], INN_DPS),
    r('A3', 'L2', ['纯暴伤输出'], [STAT.ATK, STAT.CRIT, STAT.HP]),
    BOSS_A4,
    BOSS_A5,
  ],
  天羽羽斩: [
    r('A1', 'L1', ['彼世无视防御输出'], [STAT.ATK, STAT.CRIT, STAT.HIT]),
    r('A3', 'L1', ['季', '无视防御纯暴伤'], [STAT.ATK, STAT.CRIT]),
    r('A2', 'L2', ['破防命中输出'], [STAT.ATK, STAT.CRIT, STAT.HIT]),
    BOSS_A4,
    BOSS_A5,
  ],
  预言星盘: [
    r('A1', 'L1', ['高暴增益输出'], [STAT.CRIT, STAT.ATK, STAT.HP]),
    r('A3', 'L2', ['纯暴伤增益'], [STAT.CRIT, STAT.ATK, STAT.HP]),
    r('A4', 'L2', ['生暴工具'], [STAT.CRIT, STAT.HP], { pairs: SLOT_PRESETS.a4Full }),
    BOSS_A5,
    r('A11', 'L2', ['暴击工具辅助'], [STAT.CRIT, STAT.HP]),
  ],
  月之石: [
    r('A10', 'L1', ['千姬', '召唤物高抗减敌抗'], [STAT.RES, STAT.HP, STAT.DEF]),
    r('A11', 'L1', ['召唤物辅助'], [STAT.RES, STAT.HP, STAT.DEF]),
    r('A8', 'L2', ['纯防月之石'], [STAT.DEF, STAT.HP, STAT.RES]),
    r('A4', 'L2', ['生暴召唤辅助'], [STAT.HP, STAT.CRIT, STAT.DEF, STAT.RES], {
      pairs: SLOT_PRESETS.a4Main,
      general: [STAT.SPD],
    }),
    BOSS_A5,
  ],
  纺缘锤: [
    r('A8', 'L1', ['不见岳', '初防格挡护盾'], [STAT.DEF, STAT.HP, STAT.RES]),
    r('A11', 'L1', ['生防续航辅助'], [STAT.DEF, STAT.HP, STAT.RES]),
    r('A10', 'L2', ['速抗格挡'], [STAT.RES, STAT.DEF, STAT.HP]),
    r('A4', 'L2', ['生暴格挡护盾'], INN_HEAL_SHIELD, {
      pairs: SLOT_PRESETS.a4Main,
      general: [STAT.SPD],
    }),
    r('A5', 'L2', ['泷', '防暴护盾'], [STAT.DEF, STAT.CRIT, STAT.HP], {
      pairs: SLOT_PRESETS.a5Full,
    }),
  ],
  稻荷穗箭: [
    r('A11', 'L1', ['推阴阳师行动条辅助'], INN_SUP),
    r('A13', 'L1', ['配速极速工具'], INN_SUP),
    BOSS_HEAL_A4(['生暴配速辅助']),
    BOSS_A5,
    r('A7', 'L2', ['纯攻工具'], [STAT.ATK, STAT.HP]),
    r('A1', 'L2', ['输出配速'], [STAT.ATK, STAT.CRIT]),
  ],
};

/** 展开 13 套首领御魂与 8 套助势御魂的全部规则组。@returns 规则组数组。 */
export function buildSpecialSetRuleGroups(): SoulRuleGroup[] {
  return [
    ...Object.entries(BOSS_SET_SPECS).flatMap(([setName, specs]) =>
      specs.map((spec) => buildSetGroup(setName, spec)),
    ),
    ...buildAssistSetRuleGroups(),
  ];
}

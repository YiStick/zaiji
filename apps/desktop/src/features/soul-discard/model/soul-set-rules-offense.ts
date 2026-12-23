/** @file 定义 12 套攻击/暴伤两件套御魂（攻击 11 + 暴伤 1）并聚合 10 套暴击两件套导出全部 22 套输出向规则。 */
import { SLOT_PRESETS, STAT } from './soul-archetype-slots';
import { buildSetGroup, type SetArchetypeSpec } from './soul-set-builder';
import { buildCritSetRuleGroups } from './soul-set-rules-crit';
import type { SoulRuleGroup } from './rule-preset-types';

const r = (
  code: SetArchetypeSpec['code'],
  tier: SetArchetypeSpec['tier'],
  heroes?: readonly string[],
  extra?: Partial<SetArchetypeSpec>,
): SetArchetypeSpec => ({ code, tier, heroes, ...extra });

/** 2/4/6 防御主属性防暴输出通用规格（不污染 1/3/5 及 6 暴/暴伤常规输出位）。 */
const A5_MAIN = r('A5', 'L2', ['泷', '人面树', '防暴输出'], { pairs: SLOT_PRESETS.a5Main });
/** 非暴击攻暴伤输出（季/寻香行/歌留多）专用 A3：严格不含生命加成，防止污染 6 号暴伤输出件。 */
const A3_DPS = r('A3', 'L2', ['季', '寻香行', '歌留多'], {
  pairs: SLOT_PRESETS.a3Atk,
  general: [STAT.ATK, STAT.SPD],
});

/** 4.2 攻击 11 套 + 4.3 暴击伤害 1 套的逐套流派声明表。 */
const ATTACK_SET_SPECS: Readonly<Record<string, readonly SetArchetypeSpec[]>> = {
  心眼: [
    r('A1', 'L1', ['SP红叶', '收尾输出']),
    r('A2', 'L2', ['丑时之女', '清姬']),
    r('A4', 'L2', ['生暴收尾'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A3_DPS,
  ],
  狰: [
    r('A1', 'L1', ['吸血姬', '鬼切', 'SP红叶', '犬神']),
    r('A6', 'L1', ['吸血姬', '万年竹', '反击暴抗']),
    r('A4', 'L2', ['半肉反击'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A7', 'L2', ['纯攻反击']),
  ],
  轮入道: [
    r('A1', 'L1', ['酒吞童子', '多动输出']),
    r('A9', 'L1', ['SP清姬', '帝释天', '多动控制']),
    r('A10', 'L2', ['妖琴师', '速抗多动']),
    r('A7', 'L2', ['多动纯攻']),
    r('A4', 'L2', ['多动半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
  ],
  狂骨: [
    r('A1', 'L1', ['须佐之男', '阿修罗', '天照', 'PVE主力']),
    r('A4', 'L2', ['不知火', 'SP大岳丸', '斗技半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A2', 'L2', ['丑时之女', '孔雀明王']),
    A3_DPS,
    r('A7', 'L2', ['纯攻输出']),
  ],
  鸣屋: [
    r('A1', 'L1', ['控场增伤输出']),
    r('A2', 'L1', ['孔雀明王', '4命双暴控场']),
    A3_DPS,
    r('A4', 'L2', ['生暴输出'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
  ],
  蝠翼: [
    r('A1', 'L1', ['吸血续航输出', 'SP大岳丸']),
    r('A4', 'L1', ['秘闻单刷半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A6', 'L2', ['吸血暴抗']),
    r('A7', 'L2', ['纯攻续航']),
  ],
  阴摩罗: [
    r('A1', 'L1', ['击杀回火割草输出']),
    r('A7', 'L2', ['纯攻工具']),
    r('A5', 'L2', ['泷', '极地鬼防暴'], { pairs: SLOT_PRESETS.a5Main }),
  ],
  兵主部: [
    r('A1', 'L1', ['紧那罗', '长线多段输出']),
    r('A7', 'L2', ['纯攻长线']),
    A3_DPS,
    r('A4', 'L2', ['长线半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
  ],
  贝吹坊: [
    r('A1', 'L1', ['长线前防后攻输出']),
    r('A4', 'L2', ['半肉双暴'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A7', 'L2', ['纯攻长线']),
    r('A11', 'L2', ['生存肉辅']),
  ],
  隐念: [
    r('A1', 'L1', ['天照', '须佐之男', '多段主力输出']),
    r('A2', 'L2', ['孔雀明王', '丑时之女']),
    A3_DPS,
    r('A4', 'L2', ['仅2/4/6生命半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
  ],
  尘冢: [
    r('A1', 'L1', ['数量差增伤副本输出']),
    r('A7', 'L2', ['纯攻输出']),
    A3_DPS,
    r('A4', 'L2', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
  ],
  无刀取: [
    r('A1', 'L1', ['暴伤两件套输出']),
    r('A3', 'L1', ['因幡辉夜姬', '季', '纯暴伤刚需']),
    r('A2', 'L2', ['丑时之女']),
    r('A4', 'L2', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A7', 'L2', ['纯攻增益']),
  ],
};

/** 展开 22 套输出向御魂（暴击 10 + 攻击 11 + 暴伤 1）的全部规则组。@returns 规则组数组。 */
export function buildOffenseSetRuleGroups(): SoulRuleGroup[] {
  return [
    ...buildCritSetRuleGroups(),
    ...Object.entries(ATTACK_SET_SPECS).flatMap(([setName, specs]) =>
      specs.map((spec) => buildSetGroup(setName, spec)),
    ),
  ];
}

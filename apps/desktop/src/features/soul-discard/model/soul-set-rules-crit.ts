/** @file 定义 10 套暴击两件套御魂的逐套式神流派规则（全员覆盖 4 命 A2 攻暴命中与 2/4/6 防 A5 防暴）。 */
import { SLOT_PRESETS, STAT } from './soul-archetype-slots';
import { buildSetGroup, type SetArchetypeSpec } from './soul-set-builder';
import type { SoulRuleGroup } from './rule-preset-types';

const r = (
  code: SetArchetypeSpec['code'],
  tier: SetArchetypeSpec['tier'],
  heroes?: readonly string[],
  extra?: Partial<SetArchetypeSpec>,
): SetArchetypeSpec => ({ code, tier, heroes, ...extra });

/** 2/4/6 防御主属性防暴输出通用规格（不污染 1/3/5 及 6 暴/暴伤常规输出位）。 */
const A5_MAIN = r('A5', 'L2', ['泷', '人面树', '防暴输出'], { pairs: SLOT_PRESETS.a5Main });
/** 暴击两件套仅 4 号效果命中启用的攻暴命中规格（不污染常规 1/3/5/2/6 输出胚子）。 */
const A2_HIT = r('A2', 'L2', ['雪童子', '孔雀明王', '丑时之女'], { pairs: SLOT_PRESETS.a2HitOnly });
/** 非暴击攻暴伤输出（季/寻香行/歌留多）专用 A3：严格不含生命加成。 */
const A3_DPS = r('A3', 'L2', ['季', '寻香行', '歌留多'], {
  pairs: SLOT_PRESETS.a3Atk,
  general: [STAT.ATK, STAT.SPD],
});

/** 4.1 暴击两件套（10 套）逐套声明表。 */
const CRIT_SET_SPECS: Readonly<Record<string, readonly SetArchetypeSpec[]>> = {
  破势: [
    r('A1', 'L1', ['茨林', '阿修罗', '天照', '须佐之男']),
    r('A4', 'L2', ['不知火', 'SP大岳丸', '生暴半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A2', 'L2', ['丑时之女', '破势控场']),
  ],
  针女: [
    r('A1', 'L1', ['烬天玉藻前', '大天狗', '姑获鸟', '泷夜叉姬']),
    r('A4', 'L2', ['花鸟卷', '生暴多段'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    r('A2', 'L2', ['清姬', '两面佛']),
  ],
  网切: [
    r('A1', 'L1', ['须佐之男', 'SP荒', '鬼切']),
    r('A6', 'L2', ['斗技反手输出', '鬼切']),
    r('A4', 'L2', ['半肉双暴'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A2_HIT,
  ],
  三味: [
    r('A1', 'L1', ['暴击两件散件', '输出']),
    r('A6', 'L1', ['解控反手输出']),
    r('A10', 'L2', ['解控速抗辅助']),
    r('A11', 'L2', ['解控生防辅助']),
    r('A4', 'L2', ['生暴辅助'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A2_HIT,
  ],
  伤魂鸟: [
    r('A1', 'L1', ['SP大岳丸', 'SP荒', '吸血姬']),
    r('A4', 'L1', ['SP大岳丸', '半肉生暴'], { pairs: SLOT_PRESETS.a4Main }),
    r('A6', 'L2', ['吸血姬', '4抗暴抗反手']),
    A5_MAIN,
    A2_HIT,
  ],
  镇墓兽: [
    r('A1', 'L1', ['黑童子', 'SP云外镜', '压血输出']),
    r('A4', 'L1', ['压血半肉双暴'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A2_HIT,
    r('A6', 'L2', ['暴抗反手']),
    r('A3', 'L2', ['因幡辉夜姬', '纯暴伤']),
  ],
  青女房: [
    r('A1', 'L1', ['SP雪女', 'SP大蛇', '免死输出']),
    r('A6', 'L1', ['斗技后手免死输出']),
    r('A4', 'L2', ['半肉免死'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A2_HIT,
    r('A11', 'L2', ['保命生防辅']),
  ],
  海月火玉: [
    r('A1', 'L1', ['须佐之男', '阿修罗', '天照', 'SP大蛇']),
    r('A4', 'L2', ['半肉生暴'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A3_DPS,
    r('A2', 'L2', ['孔雀明王']),
  ],
  应声虫: [
    r('A1', 'L1', ['SP荒', '不知火协战体系']),
    r('A4', 'L2', ['协战半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A2_HIT,
    r('A6', 'L2', ['暴抗协战']),
    r('A7', 'L2', ['协战纯攻']),
  ],
  片叶之苇: [
    r('A1', 'L1', ['满血先手爆发输出']),
    r('A4', 'L2', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Main }),
    A5_MAIN,
    A2_HIT,
    A3_DPS,
  ],
};

/** 展开 10 套暴击两件套御魂规则组。@returns 规则组数组。 */
export function buildCritSetRuleGroups(): SoulRuleGroup[] {
  return Object.entries(CRIT_SET_SPECS).flatMap(([setName, specs]) =>
    specs.map((spec) => buildSetGroup(setName, spec)),
  );
}

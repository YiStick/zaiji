/** @file 定义 22 套生命与防御两件套御魂（生命 11 + 防御 11）的逐套式神流派规则。 */
import { SLOT_PRESETS, STAT } from './soul-archetype-slots';
import { buildSetGroup, type SetArchetypeSpec } from './soul-set-builder';
import type { SoulRuleGroup } from './rule-preset-types';

const r = (
  code: SetArchetypeSpec['code'],
  tier: SetArchetypeSpec['tier'],
  heroes?: readonly string[],
  extra?: Partial<SetArchetypeSpec>,
): SetArchetypeSpec => ({ code, tier, heroes, ...extra });

const A5_SHIELD = r('A5', 'L2', ['防暴护盾', '防暴治疗'], { pairs: SLOT_PRESETS.a5Main });
const A1_HEAL = r('A1', 'L2', ['萤草', 'SP萤草', '攻暴治疗']);

/** 生命 11 套 + 防御 11 套的逐套流派声明表（严格对齐规范 4.4–4.5）。 */
const SUPPORT_SET_SPECS: Readonly<Record<string, readonly SetArchetypeSpec[]>> = {
  地藏像: [
    r('A4', 'L1', ['不知火', 'SP荒', '日和坊'], { pairs: SLOT_PRESETS.a4Full }),
    r('A11', 'L1', ['白藏主', '肉辅保命']),
    r('A10', 'L2', ['速抗地藏']),
    r('A9', 'L2', ['地藏速命控'], { pairs: SLOT_PRESETS.a9SpdHit }),
    r('A5', 'L2', ['防暴半肉'], { pairs: SLOT_PRESETS.a5Main }),
  ],
  薙魂: [
    r('A11', 'L1', ['千姬', '鬼王酒吞', '挡刀辅助']),
    r('A10', 'L1', ['惠比寿', '速抗挡刀']),
    r('A4', 'L2', ['因幡', '生暴挡刀'], { pairs: SLOT_PRESETS.a4Full }),
    A5_SHIELD,
    r('A8', 'L2', ['入内雀', '不见岳']),
  ],
  钟灵: [
    r('A9', 'L1', ['彼岸花', '雪童子', '多段晕控']),
    r('A11', 'L1', ['生存控场']),
    r('A4', 'L2', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Full }),
    r('A2', 'L2', ['输出彼岸花']),
  ],
  镜姬: [
    r('A11', 'L1', ['反伤肉队', '道馆防守']),
    r('A10', 'L1', ['速抗反伤']),
    r('A4', 'L2', ['生暴肉队'], { pairs: SLOT_PRESETS.a4Full }),
  ],
  树妖: [
    r('A4', 'L1', ['樱花妖', '桃花妖', '日和坊', '花鸟卷'], {
      pairs: SLOT_PRESETS.a4Full,
      general: [STAT.SPD],
    }),
    r('A11', 'L1', ['缘结神', '生防治疗']),
    A1_HEAL,
    A5_SHIELD,
    r('A10', 'L2', ['速抗治疗']),
    r('A7', 'L2', ['萤草', '攻击治疗']),
  ],
  被服: [
    r('A11', 'L1', ['减伤肉辅', '生命散件']),
    r('A4', 'L1', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Full }),
    A5_SHIELD,
    r('A10', 'L2', ['速抗肉辅']),
  ],
  涅槃之火: [
    r('A11', 'L1', ['低血回血肉位']),
    r('A4', 'L1', ['生暴续航'], { pairs: SLOT_PRESETS.a4Full }),
    A5_SHIELD,
    r('A10', 'L2', ['速抗肉辅']),
  ],
  涂佛: [
    r('A7', 'L1', ['千姬', '食灵', '追月神', '全能增伤']),
    r('A11', 'L1', ['缘结神', '生存涂佛']),
    r('A4', 'L2', ['不知火', '生暴涂佛'], { pairs: SLOT_PRESETS.a4Full }),
    A1_HEAL,
    A5_SHIELD,
    r('A8', 'L2', ['不见岳', '纯防涂佛']),
    r('A10', 'L2', ['速抗涂佛']),
    r('A9', 'L2', ['涂佛速命'], { pairs: SLOT_PRESETS.a9SpdHit }),
  ],
  恶楼: [
    r('A1', 'L1', ['长线预热输出']),
    r('A4', 'L1', ['预热半肉'], { pairs: SLOT_PRESETS.a4Full }),
    r('A11', 'L2', ['生存辅']),
    r('A7', 'L2', ['纯攻长线']),
  ],
  叠叩: [
    r('A12', 'L1', ['苍风一目连', '初暴>120%特例']),
    r('A4', 'L1', ['生暴护盾'], { pairs: SLOT_PRESETS.a4Full }),
    r('A11', 'L2', ['生存辅']),
    r('A1', 'L2', ['攻暴输出']),
  ],
  夜啼石: [
    r('A4', 'L1', ['阵亡继承生暴'], { pairs: SLOT_PRESETS.a4Full }),
    r('A11', 'L1', ['阵亡继承生存']),
    r('A1', 'L2', ['继承输出']),
    r('A10', 'L2', ['速抗继承']),
  ],
  招财猫: [
    r('A13', 'L1', ['镰鼬', '面灵气', 'SP阎魔', '一速招财']),
    r('A9', 'L1', ['SP阎魔', '帝释天', '孟婆']),
    r('A10', 'L1', ['禅心云外镜', '鬼吞', '辉夜姬']),
    r('A11', 'L1', ['千姬', '追月神', '缘结神']),
    r('A7', 'L2', ['千姬', '食灵', '纯攻招财']),
    r('A8', 'L2', ['不见岳', '入内雀', '纯防招财']),
    r('A4', 'L2', ['缘结神', '斗技半肉招财'], { pairs: SLOT_PRESETS.a4Full }),
    r('A5', 'L2', ['防暴招财'], { pairs: SLOT_PRESETS.a5Full }),
    r('A1', 'L2', ['高速输出招财']),
  ],
  木魅: [
    r('A11', 'L1', ['千姬', '白藏主', '斗技扣火']),
    r('A10', 'L1', ['禅心云外镜', '速抗木魅']),
    r('A9', 'L2', ['速命木魅']),
    r('A8', 'L2', ['不见岳', '纯防木魅']),
    r('A4', 'L2', ['半肉木魅'], { pairs: SLOT_PRESETS.a4Main }),
    r('A5', 'L2', ['防暴木魅'], { pairs: SLOT_PRESETS.a5Full }),
    r('A7', 'L2', ['纯攻木魅']),
  ],
  珍珠: [
    r('A4', 'L1', ['樱花妖', '花鸟卷', '日和坊', '缘结神'], {
      pairs: SLOT_PRESETS.a4Full,
      general: [STAT.SPD],
    }),
    r('A11', 'L1', ['治疗生盾辅助']),
    A1_HEAL,
    r('A10', 'L2', ['速抗珍珠']),
    r('A5', 'L2', ['防暴珍珠'], { pairs: SLOT_PRESETS.a5Full }),
    r('A7', 'L2', ['萤草']),
  ],
  魅妖: [
    r('A9', 'L1', ['彼岸花', '清姬', '大天狗', 'SP雪女']),
    r('A2', 'L2', ['输出彼岸花']),
    r('A5', 'L2', ['防暴控场'], { pairs: SLOT_PRESETS.a5Full }),
    r('A11', 'L2', ['生存控场']),
  ],
  雪幽魂: [
    r('A9', 'L1', ['清姬', 'SP雪女', '两面佛']),
    r('A2', 'L2', ['输出清姬', 'SP雪女']),
    r('A5', 'L2', ['防暴控场'], { pairs: SLOT_PRESETS.a5Full }),
    r('A11', 'L2', ['生存清姬']),
  ],
  反枕: [
    r('A9', 'L1', ['彼岸花', '凤凰火', '睡眠控']),
    r('A2', 'L2', ['输出彼岸花']),
    r('A5', 'L2', ['防暴控场'], { pairs: SLOT_PRESETS.a5Full }),
    r('A11', 'L2', ['生存睡眠控']),
  ],
  日女巳时: [
    r('A13', 'L1', ['鬼王酒吞', 'SP清姬', '酒吞', '高速推条']),
    r('A11', 'L1', ['高速生存推条']),
    r('A1', 'L2', ['高速输出推条']),
    r('A10', 'L2', ['速抗推条']),
    r('A5', 'L2', ['防暴推条'], { pairs: SLOT_PRESETS.a5Full }),
  ],
  出世螺: [
    r('A11', 'L1', ['斗技防秒杀肉辅']),
    r('A10', 'L1', ['速抗保命']),
    r('A8', 'L2', ['纯防出世螺']),
    r('A4', 'L2', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Main }),
    r('A5', 'L2', ['防暴肉辅'], { pairs: SLOT_PRESETS.a5Full }),
    r('A7', 'L2', ['纯攻保命']),
  ],
  火之车: [
    r('A9', 'L1', ['减益自拉条半控']),
    r('A1', 'L1', ['自拉条输出']),
    r('A2', 'L2', ['攻暴命中']),
    r('A11', 'L2', ['生存辅助']),
    r('A5', 'L2', ['防暴用途'], { pairs: SLOT_PRESETS.a5Full }),
  ],
  雨降: [
    r('A11', 'L1', ['低血吸伤保命位']),
    r('A10', 'L1', ['速抗保命']),
    r('A8', 'L2', ['纯防雨降']),
    r('A4', 'L2', ['生暴保命'], { pairs: SLOT_PRESETS.a4Main }),
    r('A5', 'L2', ['防暴用途'], { pairs: SLOT_PRESETS.a5Full }),
  ],
  奉海图: [
    r('A11', 'L1', ['延迟承伤肉位']),
    r('A10', 'L1', ['速抗肉位']),
    r('A8', 'L2', ['纯防奉海图']),
    r('A4', 'L2', ['生暴半肉'], { pairs: SLOT_PRESETS.a4Main }),
    r('A5', 'L2', ['防暴用途'], { pairs: SLOT_PRESETS.a5Full }),
  ],
};

/** 展开 22 套生命与防御两件套御魂规则组。@returns 规则组数组。 */
export function buildSupportSetRuleGroups(): SoulRuleGroup[] {
  return Object.entries(SUPPORT_SET_SPECS).flatMap(([setName, specs]) =>
    specs.map((spec) => buildSetGroup(setName, spec)),
  );
}

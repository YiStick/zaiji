/** @file 定义 13 套命中与抵抗两件套御魂（命中 6 + 抵抗 7）的逐套式神流派规则。 */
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
const A1_HEAL = r('A1', 'L2', ['萤草', 'SP萤草', '攻暴治疗护盾']);

/** 命中 6 套 + 抵抗 7 套的逐套流派声明表（严格对齐规范 4.6–4.7）。 */
const CONTROL_SET_SPECS: Readonly<Record<string, readonly SetArchetypeSpec[]>> = {
  火灵: [
    r('A13', 'L1', ['一速火灵拉条']),
    r('A11', 'L1', ['追月神', '千姬', '供火生存']),
    r('A9', 'L1', ['SP阎魔', '帝释天', '速命火灵']),
    r('A7', 'L1', ['SP追月', '食灵', '纯攻火灵']),
    r('A10', 'L2', ['速抗火灵']),
    r('A8', 'L2', ['不见岳', '纯防火灵']),
    r('A3', 'L2', ['因幡辉夜姬']),
    r('A4', 'L2', ['缘结神', '生暴火灵'], { pairs: SLOT_PRESETS.a4Full, general: [STAT.SPD] }),
    A5_SHIELD,
    r('A1', 'L2', ['攻暴火灵']),
  ],
  蚌精: [
    r('A4', 'L1', ['辉夜姬', '因幡', '千姬', '匣中少女'], {
      pairs: SLOT_PRESETS.a4Full,
      general: [STAT.SPD],
    }),
    r('A11', 'L1', ['生防蚌精盾']),
    A5_SHIELD,
    A1_HEAL,
    r('A10', 'L2', ['速抗蚌精']),
    r('A9', 'L2', ['速命蚌精']),
    r('A3', 'L2', ['因幡暴伤盾'], { pairs: SLOT_PRESETS.a3Hp, general: [STAT.HP, STAT.SPD] }),
  ],
  飞缘魔: [
    r('A9', 'L1', ['阎魔', 'SP阎魔', '帝释天', '兵俑', '孟婆']),
    r('A13', 'L1', ['阎魔一速散件']),
    r('A2', 'L2', ['攻暴命中']),
    r('A11', 'L2', ['生存控场']),
  ],
  遗念火: [
    r('A13', 'L1', ['一速遗念火']),
    r('A9', 'L1', ['帝释天', 'SP阎魔', '速命遗念火']),
    r('A11', 'L1', ['千姬', 'SP追月', '供火生存']),
    r('A10', 'L2', ['速抗遗念火']),
    r('A7', 'L2', ['食灵', '千姬', '纯攻遗念火']),
    r('A8', 'L2', ['不见岳', '纯防遗念火']),
    r('A3', 'L2', ['因幡辉夜姬']),
    r('A4', 'L2', ['缘结神', '花鸟卷', '生暴治疗护盾'], {
      pairs: SLOT_PRESETS.a4Full,
      general: [STAT.SPD],
    }),
    A5_SHIELD,
    r('A1', 'L2', ['攻暴遗念火']),
  ],
  元兴寺: [
    r('A9', 'L1', ['控场易伤辅助']),
    r('A2', 'L1', ['控场易伤输出']),
    r('A1', 'L2', ['攻暴输出']),
    r('A11', 'L2', ['生存辅助']),
  ],
  油赤子: [
    r('A9', 'L1', ['灵元队伍速命控']),
    r('A11', 'L1', ['灵元生存替火']),
    r('A8', 'L2', ['灵元纯防']),
    r('A7', 'L2', ['纯攻替火']),
    r('A10', 'L2', ['速抗油赤子'], { pairs: SLOT_PRESETS.a10SpdRes }),
  ],
  返魂香: [
    r('A10', 'L1', ['兵俑', 'SP荒队', '御馔津']),
    r('A9', 'L1', ['反控速命']),
    r('A6', 'L2', ['御馔津', '暴抗反手']),
    r('A11', 'L2', ['生存反魂香']),
  ],
  魍魉之匣: [
    r('A9', 'L1', ['彼岸花', '清姬', '多段随机控']),
    r('A10', 'L1', ['速抗魍魉']),
    r('A2', 'L2', ['输出彼岸花']),
    r('A6', 'L2', ['暴抗反手']),
    r('A11', 'L2', ['生存控场']),
  ],
  幽谷响: [
    r('A10', 'L1', ['反弹控制后手']),
    r('A6', 'L2', ['暴抗反手']),
    r('A11', 'L2', ['生存肉辅']),
  ],
  骰子鬼: [
    r('A6', 'L1', ['吸血姬', '御馔津', '鸦天狗', '抵抗反击']),
    r('A10', 'L1', ['纯速抗反击']),
    r('A1', 'L2', ['反击攻暴']),
    r('A4', 'L2', ['反击半肉'], { pairs: SLOT_PRESETS.a4Main }),
  ],
  共潜: [
    r('A10', 'L1', ['禅心云外镜', '鬼吞', '斗技驱散']),
    r('A11', 'L1', ['千姬', '缘结神', '生防驱散']),
    r('A7', 'L2', ['纯攻共潜']),
    r('A8', 'L2', ['纯防共潜']),
    r('A4', 'L2', ['缘结神', '生暴共潜'], { pairs: SLOT_PRESETS.a4Full, general: [STAT.SPD] }),
    A5_SHIELD,
    r('A9', 'L2', ['速命共潜'], { pairs: SLOT_PRESETS.a9SpdHit }),
  ],
  钓瓶火: [
    r('A11', 'L1', ['缘结神', '追月神', '千姬', '回火治疗']),
    r('A10', 'L1', ['速抗回火']),
    r('A8', 'L2', ['不见岳', '防御治疗']),
    r('A4', 'L2', ['缘结神', '花鸟卷', '生暴治疗'], {
      pairs: SLOT_PRESETS.a4Full,
      general: [STAT.SPD],
    }),
    A5_SHIELD,
    A1_HEAL,
    r('A7', 'L2', ['纯攻回火']),
  ],
  夜送犬: [
    r('A10', 'L1', ['受控叠层速抗']),
    r('A6', 'L1', ['抵抗反手输出']),
    r('A11', 'L2', ['生存肉辅']),
  ],
};

/** 展开 13 套命中与抵抗两件套御魂规则组。@returns 规则组数组。 */
export function buildControlSetRuleGroups(): SoulRuleGroup[] {
  return Object.entries(CONTROL_SET_SPECS).flatMap(([setName, specs]) =>
    specs.map((spec) => buildSetGroup(setName, spec)),
  );
}

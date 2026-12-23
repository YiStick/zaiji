/** @file 定义御魂雷达规则版本、核心套装清单、单套装十一维总表与生态动态有效轴映射。 */
import type { RadarAxisId, RadarSuitEcosystem, SingleStatKind } from './radar-types';
import { suitDirections } from '../../../shared/catalog/soul-directions';
export { GLOBAL_RADAR_AXES, SINGLE_STAT_CONFIG, SINGLE_SUIT_ANCHORS } from './radar-anchors';

/** 御魂雷达规则与锚点版本号，用于结果留痕与版本隔离。 */
export const RADAR_RULE_VERSION = 'radar-v1.0';

/** 单套装统一参考基础面板，避免因账号未持有或未六星导致雷达刻度漂移。 */
export const RADAR_REF_BASE = {
  /** 攻击输出参考（六星 40 级觉醒高攻标杆）。 */
  attack: 3296,
  /** 防御特化参考（六星 40 级高防标杆）。 */
  defense: 518,
  /** 生命特化参考（六星 40 级高生标杆）。 */
  hp: 12540,
  /** 速度参考（常见 112 速，超星 128 需御魂提供 ≥16 速）。 */
  speed: 112,
  /** 暴击与暴击伤害基础值。 */
  crit: 0.1,
  critDamage: 1.5,
  /** 命中与抵抗基础值。 */
  effectHit: 0,
  effectResist: 0,
} as const;

/** 18 套默认展示的核心主流套装编号（严格使用 soul-catalog.json 标准编号）。 */
export const RADAR_CORE_SUIT_IDS: readonly string[] = [
  '300048',
  '300086',
  '300055',
  '300083',
  '300030',
  '300022',
  '300036',
  '300010',
  '300019',
  '300079',
  '300080',
  '300034',
  '300008',
  '300035',
  '300089',
  '300003',
  '300021',
  '300039',
];

/** 单套装十一维完整轴序表。 */
export const ALL_SINGLE_SUIT_AXES: readonly RadarAxisId[] = [
  'speed',
  'atk_cdmg',
  'def_cdmg',
  'hp_cdmg',
  'spd_atk_crit',
  'spd_hit',
  'spd_res',
  'pure_atk',
  'pure_cdmg',
  'single_stat',
  'thickness',
];

/** 单套装各轴展示名称。 */
export const SINGLE_SUIT_AXIS_LABELS: Readonly<Record<RadarAxisId, string>> = {
  speed: '极速',
  atk_cdmg: '攻×爆伤',
  def_cdmg: '防×爆伤',
  hp_cdmg: '生×爆伤',
  spd_atk_crit: '速攻暴',
  spd_hit: '速命',
  spd_res: '速抗',
  pure_atk: '纯攻',
  pure_cdmg: '纯爆伤',
  single_stat: '单维特化',
  thickness: '成品厚度',
};

/** 各生态默认动态启用的 6 个有效轴，防止无意义维度拉低雷达。 */
export const ECOSYSTEM_DEFAULT_AXES: Readonly<Record<RadarSuitEcosystem, readonly RadarAxisId[]>> =
  {
    output: ['atk_cdmg', 'spd_atk_crit', 'pure_atk', 'pure_cdmg', 'speed', 'thickness'],
    speed_support: ['speed', 'spd_hit', 'spd_res', 'pure_cdmg', 'single_stat', 'thickness'],
    control: ['speed', 'spd_hit', 'single_stat', 'spd_res', 'hp_cdmg', 'thickness'],
    counter_defense: ['speed', 'spd_res', 'def_cdmg', 'hp_cdmg', 'single_stat', 'thickness'],
  };

/** 控制类套装名称集合。 */
const CONTROL_SUITS = new Set([
  '雪幽魂',
  '钟灵',
  '魍魉之匣',
  '魅妖',
  '元兴寺',
  '反枕',
  '飞缘魔',
  '日女巳时',
  '火之车',
]);

/** 速度功能类套装名称集合。 */
const SPEED_SUPPORT_SUITS = new Set([
  '招财猫',
  '火灵',
  '遗念火',
  '共潜',
  '蚌精',
  '油赤子',
  '轮入道',
  '涂佛',
  '钓瓶火',
]);

/** 根据套装名称判定所属生态分类。@param suitName 套装中文名称。@returns 生态分类。 */
export function resolveSuitEcosystem(suitName: string): RadarSuitEcosystem {
  if (CONTROL_SUITS.has(suitName)) return 'control';
  if (SPEED_SUPPORT_SUITS.has(suitName)) return 'speed_support';
  if (
    suitDirections['暴击套'].includes(suitName) ||
    suitDirections['攻击套'].includes(suitName) ||
    suitDirections['暴击伤害'].includes(suitName)
  ) {
    return 'output';
  }
  return 'counter_defense';
}

/** 根据套装两件套属性与生态推导单维特化方向。@param suitName 套装中文名称。@returns 单维属性键。 */
export function resolveSingleStatKind(suitName: string): SingleStatKind {
  if (suitDirections['命中套'].includes(suitName) || CONTROL_SUITS.has(suitName)) {
    return 'effectHit';
  }
  if (suitDirections['抵抗套'].includes(suitName)) return 'effectResist';
  if (suitDirections['防御套'].includes(suitName)) return 'defense';
  return 'hp';
}

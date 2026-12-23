/** @file 定义御魂雷达全局八维与单套装十一维的公开透明分段基准锚点（起步25/达标60/毕业85/顶配100）。 */
import type { GlobalRadarAxisId, RadarAnchors, RadarAxisId, SingleStatKind } from './radar-types';

/** 构造四档公开基准锚点对象。@param starter 起步。@param pass 达标。@param graduate 毕业。@param top 顶配。@param unit 单位。@param formulaNote 口径说明。@returns 锚点对象。 */
function anchor(
  starter: number,
  pass: number,
  graduate: number,
  top: number,
  unit: string,
  formulaNote: string,
): RadarAnchors {
  return { starter, pass, graduate, top, unit, formulaNote };
}

/** 账号全局八维轴元信息与公开分段基准锚点。 */
export const GLOBAL_RADAR_AXES: ReadonlyArray<{
  id: GlobalRadarAxisId;
  label: string;
  anchors: RadarAnchors;
}> = [
  {
    id: 'raw_speed',
    label: '散件极速',
    anchors: anchor(140, 152, 157, 161, '速', '六星+15 散件六件御魂提供速度之和'),
  },
  {
    id: 'set_speed',
    label: '功能套一速',
    anchors: anchor(
      135,
      148,
      154,
      158,
      '速',
      '招财/火灵/遗念火/共潜/蚌精等核心功能四件套最高御魂速度',
    ),
  },
  {
    id: 'pve_output',
    label: '攻暴输出',
    anchors: anchor(
      20000,
      26000,
      29500,
      32500,
      '面板',
      '主流输出四件套在满暴≥100%下的最高 攻击×总暴伤倍率',
    ),
  },
  {
    id: 'def_hp_spec',
    label: '防御特化',
    anchors: anchor(1600, 2100, 2450, 2750, '防', '全库最优防御配装最终防御（支持防御 2+2+2）'),
  },
  {
    id: 'control_res',
    label: '速命/速抗',
    anchors: anchor(130, 146, 153, 158, '速', '全库 4 号位主命中或主抵抗前提下的最高散件御魂速度'),
  },
  {
    id: 'pure_support',
    label: '纯爆伤辅助',
    anchors: anchor(290, 350, 385, 410, '%', '全库散件最高最终暴击伤害（基础 150%+御魂加成）'),
  },
  {
    id: 'high_score_depth',
    label: '高收益厚度',
    anchors: anchor(40, 140, 320, 550, '件', '基于真实强化记录(rattr)统计的高收益六星+15成品总数'),
  },
  {
    id: 'embryo_potential',
    label: '胚子潜力',
    anchors: anchor(10, 35, 80, 150, '件', '仓库 0~14 级按剩余次数可达极品门槛的六星高潜胚子数'),
  },
];

/** 单套装各通用轴公开基准锚点。 */
export const SINGLE_SUIT_ANCHORS: Readonly<
  Record<Exclude<RadarAxisId, 'single_stat'>, RadarAnchors>
> = {
  speed: anchor(130, 145, 152, 157, '速', '本套装四件套下最高御魂提供速度之和'),
  atk_cdmg: anchor(18000, 24000, 28000, 31500, '面板', '本套装满暴≥100%下标准攻击参考面板 A×D'),
  def_cdmg: anchor(2200, 3000, 3600, 4200, '面板', '本套装满暴≥100%下标准防御参考面板 F×D'),
  hp_cdmg: anchor(52000, 68000, 82000, 94000, '面板', '本套装满暴≥100%下标准生命参考面板 H×D'),
  spd_atk_crit: anchor(
    16000,
    21000,
    25000,
    28500,
    '面板',
    '本套装超星（总速≥128）且满暴≥100%下的攻×爆伤面板',
  ),
  spd_hit: anchor(115, 135, 146, 153, '速', '本套装 4 号位主效果命中前提下的最高御魂速度'),
  spd_res: anchor(115, 135, 146, 153, '速', '本套装 4 号位主效果抵抗前提下的最高御魂速度'),
  pure_atk: anchor(7500, 9000, 10200, 11000, '攻', '本套装最高最终攻击（含固定攻击）'),
  pure_cdmg: anchor(260, 320, 360, 395, '%', '本套装最高最终暴击伤害（基础 150%+御魂加成）'),
  thickness: anchor(6, 16, 30, 48, '当量', '本套装高收益件数 + 可独立成套数×4（基于真实 rattr）'),
};

/** 单维特化轴按具体属性方向细分的标签与公开锚点。 */
export const SINGLE_STAT_CONFIG: Readonly<
  Record<SingleStatKind, { label: string; anchors: RadarAnchors }>
> = {
  effectHit: {
    label: '单维·命中',
    anchors: anchor(120, 155, 180, 200, '%', '本套装最高最终效果命中'),
  },
  effectResist: {
    label: '单维·抵抗',
    anchors: anchor(120, 155, 180, 200, '%', '本套装最高最终效果抵抗'),
  },
  defense: {
    label: '单维·防御',
    anchors: anchor(1300, 1750, 2100, 2400, '防', '本套装最高最终防御'),
  },
  hp: {
    label: '单维·生命',
    anchors: anchor(30000, 38000, 44000, 49000, '生', '本套装最高最终生命'),
  },
};

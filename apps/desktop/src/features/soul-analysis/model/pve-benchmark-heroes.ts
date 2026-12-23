/** @file 定义 6 位 PVE 输出标杆式神模板（含不可暴击的季、SP 防暴云间不见岳与间伤空相面灵气）。 */
import type { PveBenchmarkHero } from './pve-types';

/** 默认标杆式神编号（须佐之男）。 */
export const defaultPveBenchmarkHeroId = '389';

/** 6 位标杆 PVE 输出式神模板，默认以官网六星四十级裸面板评测避免达标线漂移。 */
export const pveBenchmarkHeroes: readonly PveBenchmarkHero[] = [
  {
    id: '389',
    name: '须佐之男',
    rarity: 'SSR',
    metric: 'attackCritDamage',
    panelMode: 'total',
    defaultFullCrit: true,
    canCrit: true,
    defaultMinSpeed: null,
    speedPresets: [128],
    qualifiedLine: 28000,
    graduatedLine: 30000,
    label: '默认攻暴标杆',
    note: '高基础攻击通用标杆，28000/30000 为产品参考线，支持一键开启超星 >= 128',
  },
  {
    id: '556',
    name: '天照',
    rarity: 'SSR',
    metric: 'attackCritDamage',
    panelMode: 'total',
    defaultFullCrit: true,
    canCrit: true,
    defaultMinSpeed: null,
    speedPresets: [128],
    qualifiedLine: 26500,
    graduatedLine: 28500,
    label: '群攻爆发标杆',
    note: '初始 160% 暴伤与 119 速度，适合对比超星与高速群攻面板',
  },
  {
    id: '364',
    name: '阿修罗',
    rarity: 'SSR',
    metric: 'attackCritDamage',
    panelMode: 'total',
    defaultFullCrit: true,
    canCrit: true,
    defaultMinSpeed: 142,
    speedPresets: [128, 142, 158],
    qualifiedLine: 24500,
    graduatedLine: 26500,
    label: '高速攻暴标杆',
    note: '默认携带 142 速门槛检验速攻暴厚度，可自由切换 128/142/158 或取消限速',
  },
  {
    id: '392',
    name: '季',
    rarity: 'SSR',
    metric: 'attackCritDamage',
    panelMode: 'total',
    defaultFullCrit: false,
    canCrit: false,
    defaultMinSpeed: null,
    speedPresets: [128],
    qualifiedLine: 28000,
    graduatedLine: 30500,
    label: '不可暴特例',
    note: '机制不可暴击但结算暴伤，自动关闭满暴约束，仅最大化纯攻击乘以暴伤',
  },
  {
    id: '586',
    name: '云间不见岳',
    rarity: 'SP',
    metric: 'defenseCritDamage',
    panelMode: 'total',
    defaultFullCrit: true,
    canCrit: true,
    defaultMinSpeed: null,
    speedPresets: [128],
    qualifiedLine: 5000,
    graduatedLine: 5600,
    label: 'SP 满暴防×爆伤',
    note: '满暴防御伤害独立赛道；结果仅作面板参考，未校验初始攻击二十倍伤害上限',
  },
  {
    id: '366',
    name: '空相面灵气',
    rarity: 'SP',
    metric: 'critDamage',
    panelMode: 'total',
    defaultFullCrit: false,
    canCrit: true,
    defaultMinSpeed: null,
    speedPresets: [128],
    qualifiedLine: 3.1,
    graduatedLine: 3.4,
    label: 'SP 间伤纯爆伤',
    note: '间接伤害无需满暴，默认最大化总暴伤（310%/340% 按小数 3.1/3.4 计）',
  },
];

/**
 * 根据式神编号查找标杆输出模板。
 * @param heroId 官网式神编号。
 * @returns 匹配的标杆模板，未收录时返回空。
 */
export function findBenchmarkHero(heroId: string): PveBenchmarkHero | null {
  return pveBenchmarkHeroes.find((item) => item.id === heroId) ?? null;
}

/** @file 定义核心辅助组（下）：思金神、伊邪那美、丑时之女×2、卑弥呼。 */
import type { PveAssistPreset } from './pve-types';

/** 二号位主速度约束常量。 */
const slot2Speed = { 2: ['speedAdditionVal'] as const };

/** 二号位主速度且四号位主效果命中约束常量。 */
const slot2Speed4Hit = {
  2: ['speedAdditionVal'] as const,
  4: ['debuffEnhance'] as const,
};

/** 参考图二核心 8 位中的后 4 位辅助（纯攻、速命与极限速度赛道）。 */
export const pveCoreAssistPartB: readonly PveAssistPreset[] = [
  {
    id: 'sijinshen',
    heroId: '601',
    heroName: '思金神',
    rarity: 'SSR',
    group: 'core',
    roleTag: '纯攻辅助',
    plans: [
      {
        planId: 'sijinshen-yinge-atk',
        label: '隐歌总攻击',
        recipe: { kind: 'fourPlusTwo', fourSuitId: '300086', twoSuitId: '300077' },
        metric: 'attack',
        panelMode: 'total',
        requireFullCrit: false,
        qualifiedLine: 8000,
        graduatedLine: 8500,
        note: '隐念+鬼灵歌伎总攻击口径，计入固定攻击；启蒙受初始攻击上限约束',
      },
    ],
  },
  {
    id: 'yixienamei',
    heroId: '557',
    heroName: '伊邪那美',
    rarity: 'SSR',
    group: 'core',
    roleTag: '速命增伤',
    plans: [
      {
        planId: 'yixienamei-yuanhuang-hit',
        label: '元夜 2速4命总命中',
        recipe: { kind: 'fourPlusTwo', fourSuitId: '300089', twoSuitId: '300091' },
        metric: 'effectHit',
        panelMode: 'total',
        requireFullCrit: false,
        mainAttrs: slot2Speed4Hit,
        qualifiedLine: 1.5,
        graduatedLine: 2.0,
        note: '元兴寺+夜荒魂 2 号位主速 4 号位主命中，总效果命中口径（150%/200%）',
      },
    ],
  },
  {
    id: 'choushizhinv',
    heroId: '228',
    heroName: '丑时之女',
    rarity: 'R',
    group: 'core',
    roleTag: '草人增伤',
    plans: [
      {
        planId: 'choushi-kuanghuang-hit',
        label: '狂荒 2速总命中',
        recipe: { kind: 'fourPlusTwo', fourSuitId: '300048', twoSuitId: '300052' },
        metric: 'effectHit',
        panelMode: 'total',
        requireFullCrit: false,
        mainAttrs: slot2Speed,
        qualifiedLine: 1.5,
        graduatedLine: 1.8,
        note: '狂骨+荒骷髅 2 号位主速，总效果命中口径（150%/180%）',
      },
      {
        planId: 'choushi-yinhuang-hit',
        label: '隐荒 2速总命中',
        recipe: { kind: 'fourPlusTwo', fourSuitId: '300086', twoSuitId: '300052' },
        metric: 'effectHit',
        panelMode: 'total',
        requireFullCrit: false,
        mainAttrs: slot2Speed,
        qualifiedLine: 1.5,
        graduatedLine: 1.8,
        note: '隐念+荒骷髅 2 号位主速，总效果命中口径（150%/180%）',
      },
    ],
  },
  {
    id: 'beimihu',
    heroId: '583',
    heroName: '卑弥呼',
    rarity: 'SSR',
    group: 'core',
    roleTag: '极限速度',
    plans: [
      {
        planId: 'beimihu-scatter-spd',
        label: '散件速度加成',
        recipe: { kind: 'scatter' },
        metric: 'speed',
        panelMode: 'bonus',
        requireFullCrit: false,
        qualifiedLine: 159,
        graduatedLine: 161,
        note: '纯御魂速度加成（+）口径，不含基础速度 119',
      },
    ],
  },
];

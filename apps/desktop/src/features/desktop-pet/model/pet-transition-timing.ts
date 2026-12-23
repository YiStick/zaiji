/** @file 使用原版 AnimationConfig 中对应动作对的过渡时长。 */
import type { PetCharacterId } from './pet-catalog';

/** 笼梦祸津神的原版公共目标列，来源为 sp_huojinshen.animconfig 的 TransitInfo。 */
const huojinshenTargets = [
  'book',
  'book2',
  'idle',
  'lose',
  'pose',
  'skill0',
  'skill1',
  'skill2',
  'touch_leg',
  'walk',
  'win',
];
/** 原版公共目标列的来源行；watch 只有自己的重播项。 */
const huojinshenSources = [
  'book',
  'book2',
  'born_show',
  'die',
  'hit',
  'idle',
  'lose',
  'pose',
  'skill0',
  'skill1',
  'skill2',
  'touch_head',
  'touch_leg',
  'walk',
  'win',
  'a',
  'e',
  'o',
  'dtg',
  'rch',
  'jqx',
  'i',
  'f',
  'u',
  'bmp',
  'skin',
  'born',
  'xuanfa',
];
/** 原版允许同名重播的额外目标；book 行没有 book→book 项。 */
const huojinshenReplays = ['born_show', 'die', 'hit', 'touch_head', 'watch'];

/** 蝶步韶华的原版 120 毫秒动作对，来源为 s1_buzhihuo.animconfig 的 TransitInfo。 */
const shiranuiTargets: Readonly<Record<string, readonly string[]>> = {
  idle: [
    'book',
    'skill0',
    'skill1',
    'skill1_1',
    'skill2',
    'skill3',
    'skill5',
    'die',
    'hit',
    'pose',
    'stun',
    'walk',
    'pose2',
    'book2',
    'touch_head',
    'touch_leg',
  ],
  book: ['idle'],
  skill0: ['idle'],
  skill1: ['idle'],
  skill1_1: ['idle'],
  skill2: ['idle'],
  skill3: ['idle'],
  skill5: ['idle'],
  born: ['idle'],
  die: ['idle'],
  hit: ['idle'],
  pose: ['idle'],
  stun: ['idle', 'idle2'],
  walk: ['idle'],
  watch: ['lose', 'win'],
  die2: ['idle2'],
  hit2: ['idle2'],
  pose2: ['idle'],
  skill4_0: ['skill4_1'],
  skill4_end: ['idle'],
  idle2: ['stun', 'die2', 'hit2', 'pose2', 'skill4_0'],
  book2: ['idle'],
  touch_head: ['idle'],
  touch_leg: ['idle'],
};

/**
 * 查询动作对的已知时长，缺失时用短桌面过渡承接当前姿势。
 * @param character 当前桌崽编号。
 * @param from 退出的原版动作。
 * @param to 进入的原版动作。
 * @returns 过渡秒数。
 */
export function petTransitionSeconds(
  character: PetCharacterId | undefined,
  from: string,
  to: string,
): number {
  if (character === 'shiranui' && shiranuiTargets[from]?.includes(to)) return 0.12;
  if (
    character === 'sp-huojinshen' &&
    ((from === to && huojinshenReplays.includes(from)) ||
      (huojinshenSources.includes(from) &&
        huojinshenTargets.includes(to) &&
        !(from === 'book' && to === 'book')))
  )
    return 0.2;
  return 0.18;
}

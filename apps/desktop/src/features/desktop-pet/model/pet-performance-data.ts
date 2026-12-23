/** @file 存放内置三款角色的原版动作分组静态清单，作为纯数据叶子模块避免循环依赖。 */
import {
  isBuiltinPetCharacterId,
  type BuiltinPetCharacterId,
  type PetCharacterId,
} from './pet-catalog';

/** 用户可选动作编号，支持内置动作及未来动态模型动作。 */
export type PetPerformanceId = string;

/** 一个用户可选动作的名称与原版片段编号。 */
export interface PetPerformance {
  /** 模型中实际存在的片段编号。 */
  id: PetPerformanceId;
  /** 用户可理解的动作名称。 */
  label: string;
}

/** 常用互动和展示沿用原有入口；其余完整原版动作在更多动作中手动播放。 */
const builtinFeaturedPerformances: Readonly<
  Record<BuiltinPetCharacterId, readonly PetPerformance[]>
> = {
  ootengu: [
    { id: 'touch_head', label: '戴盔互动' },
    { id: 'touch_leg', label: '触碰回应' },
    { id: 'win', label: '展翼' },
    { id: 'watch', label: '观察' },
    { id: 'idle2', label: '坐下休息' },
    { id: 'touch_body', label: '触碰身体' },
  ],
  shiranui: [
    { id: 'book', label: '起舞' },
    { id: 'book2', label: '蝶舞' },
    { id: 'pose', label: '展扇' },
    { id: 'touch_head', label: '轻触发饰' },
    { id: 'touch_leg', label: '触碰回应' },
    { id: 'win', label: '谢幕' },
  ],
  'sp-huojinshen': [
    { id: 'book', label: '笼梦展示' },
    { id: 'book2', label: '双面展示' },
    { id: 'pose', label: '式神姿态' },
    { id: 'born_show', label: '登场' },
    { id: 'touch_head', label: '摸头回应' },
    { id: 'touch_leg', label: '触碰回应' },
    { id: 'win', label: '胜利展示' },
  ],
};

/** 展开后可以逐段回放的原版动作。 */
const builtinExtraPerformances: Readonly<Record<BuiltinPetCharacterId, readonly PetPerformance[]>> =
  {
    ootengu: [
      { id: 'idle', label: '待机' },
      { id: 'book', label: '式神录展示' },
      { id: 'born', label: '战斗入场' },
      { id: 'born_show', label: '展示入场' },
      { id: 'caidan', label: '彩蛋' },
      { id: 'change_1', label: '形态切换' },
      { id: 'change_1_sp', label: '形态切换变体' },
      { id: 'die', label: '倒下' },
      { id: 'hit', label: '受击' },
      { id: 'lose', label: '战败' },
      { id: 'pose', label: '式神姿态' },
      { id: 'skill0', label: '技能 0' },
      { id: 'skill1', label: '技能 1' },
      { id: 'skill2', label: '技能 2' },
      { id: 'stun', label: '眩晕' },
      { id: 'walk', label: '移动' },
      { id: 'xuanfa', label: '宣传展示' },
    ],
    shiranui: [
      { id: 'idle', label: '待机' },
      { id: 'idle2', label: '战斗待机' },
      { id: 'born', label: '登场' },
      { id: 'die', label: '倒下' },
      { id: 'die2', label: '战斗二态倒下' },
      { id: 'hit', label: '受击' },
      { id: 'hit2', label: '战斗二态受击' },
      { id: 'lose', label: '战败' },
      { id: 'pose2', label: '战斗二态展扇' },
      { id: 'skill0', label: '技能 0' },
      { id: 'skill1', label: '技能 1' },
      { id: 'skill1_1', label: '技能 1 变体' },
      { id: 'skill1_jb_1', label: '羁绊技能 1' },
      { id: 'skill2', label: '技能 2' },
      { id: 'skill3', label: '技能 3' },
      { id: 'skill4', label: '技能 4' },
      { id: 'skill4_0', label: '技能 4 分段展示' },
      { id: 'skill4_1', label: '技能 4 中段' },
      { id: 'skill4_end', label: '技能 4 收势' },
      { id: 'skill5', label: '技能 5' },
      { id: 'skill5_1', label: '技能 5 变体' },
      { id: 'stun', label: '眩晕' },
      { id: 'walk', label: '移动' },
      { id: 'watch', label: '观察' },
    ],
    'sp-huojinshen': [
      { id: 'idle', label: '待机' },
      { id: 'born', label: '战斗入场' },
      { id: 'die', label: '倒下' },
      { id: 'hit', label: '受击' },
      { id: 'lose', label: '战败' },
      { id: 'skill0', label: '技能 0' },
      { id: 'skill1', label: '技能 1' },
      { id: 'skill2', label: '技能 2' },
      { id: 'walk', label: '移动' },
      { id: 'watch', label: '观察' },
      { id: 'xuanfa', label: '宣传展示' },
      { id: 'xuanfa1', label: '宣传展示变体' },
    ],
  };

/** 查询形象可用动作。@param character 形象编号。@returns 按展示顺序排列的动作。 */
export function petPerformances(character: PetCharacterId): readonly PetPerformance[] {
  if (!isBuiltinPetCharacterId(character)) return [];
  return [...builtinFeaturedPerformances[character], ...builtinExtraPerformances[character]];
}

/** @param character 形象编号。@returns 常用动作和可展开的更多动作。 */
export function petPerformanceGroups(character: PetCharacterId) {
  if (!isBuiltinPetCharacterId(character))
    return {
      featured: [] as readonly PetPerformance[],
      more: [] as readonly PetPerformance[],
    };
  return {
    featured: builtinFeaturedPerformances[character],
    more: builtinExtraPerformances[character],
  };
}

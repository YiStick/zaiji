/** @file 桌宠动作统一对外入口，聚合内置动作校验、分组查询与动态动作解析能力。 */
import { isBuiltinPetCharacterId, type PetCharacterId } from './pet-catalog';
import {
  petPerformanceGroups,
  petPerformances,
  type PetPerformance,
  type PetPerformanceId,
} from './pet-performance-data';

export {
  buildAnimationClipsFromNames,
  labelForPetAnimation,
  parsePetAnimationsJson,
  type PetAnimationClipInfo,
} from './pet-animations';
export { petPerformanceGroups, petPerformances, type PetPerformance, type PetPerformanceId };

/** 动态模型动作名格式校验，阻止非法字符串经跨窗口事件注入。 */
const dynamicActionPattern = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * 检查未知事件是否属于当前形象的可播放动作。
 * 内置角色按精确白名单校验；未来动态扩展角色按安全标识符规则校验。
 * @param character 当前形象。
 * @param action 未知编号。
 * @returns 是否支持。
 */
export function isPetPerformance(
  character: PetCharacterId,
  action: unknown,
): action is PetPerformanceId {
  if (typeof action !== 'string') return false;
  if (isBuiltinPetCharacterId(character))
    return petPerformances(character).some((item) => item.id === action);
  return dynamicActionPattern.test(action);
}

/** @file 式神实例技能等级提取与单遍 O(K) 最高练度实例挑选辅助函数。 */
import type { CharacterRecord } from '../../../shared/types/character-types';

/** 提取式神实例的真实技能等级数组（按账号读取的实际技能数量，不再强截 3 位）。 */
export function extractHeroSkillLevels(hero: CharacterRecord): number[] | null {
  if (!Array.isArray(hero.skills) || hero.skills.length === 0) return null;
  const ordered = hero.selectedSkillIds?.length
    ? hero.selectedSkillIds.map((id) =>
        hero.skills?.find((item) => String(item.skill_id ?? item.id) === String(id)),
      )
    : hero.skills;
  const levels = ordered.map((item) => {
    const lv = item?.level;
    return typeof lv === 'number' && Number.isInteger(lv) && lv > 0 ? lv : 1;
  });
  return levels.length > 0 ? levels : null;
}

/** 计算式神实例总技能等级。@param hero 实例。@returns 总技能等级。 */
function heroSkillLevelSum(hero: CharacterRecord): number {
  const levels = extractHeroSkillLevels(hero);
  if (!levels) return 0;
  let sum = 0;
  for (let i = 0; i < levels.length; i++) sum += levels[i];
  return sum;
}

/** 从同类型多只式神中单遍 O(K) 选出最高练度实例，避免在排序比较器中重复解析技能等级。 */
export function pickBestHeroInstance(instances: readonly CharacterRecord[]): CharacterRecord {
  let best = instances[0];
  let bestStar = best.star ?? 0;
  let bestLevel = best.level ?? 0;
  let bestSkillSum: number | null = null;
  for (let i = 1; i < instances.length; i++) {
    const candidate = instances[i];
    const star = candidate.star ?? 0;
    if (star !== bestStar) {
      if (star > bestStar) {
        best = candidate;
        bestStar = star;
        bestLevel = candidate.level ?? 0;
        bestSkillSum = null;
      }
      continue;
    }
    const level = candidate.level ?? 0;
    if (level !== bestLevel) {
      if (level > bestLevel) {
        best = candidate;
        bestLevel = level;
        bestSkillSum = null;
      }
      continue;
    }
    if (bestSkillSum === null) bestSkillSum = heroSkillLevelSum(best);
    const candSkillSum = heroSkillLevelSum(candidate);
    if (candSkillSum > bestSkillSum) {
      best = candidate;
      bestSkillSum = candSkillSum;
    }
  }
  return best;
}

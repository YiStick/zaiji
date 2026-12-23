/** @file 按需加载并缓存式神真实技能槽位元数据，供式神检查器实时联动技能数、上限与可锁技能。 */
import { useEffect, useState } from 'react';
import { getHeroSkills } from '../../../shared/catalog/skill-details';
import { resolveHeroSkillSlots } from '../model/lineup-skill-meta';
import type { HeroSkillSlotMeta } from '../model/lineup-skill-meta';

/** 进程内缓存：按 `${heroId}:${awake}` 复用已解析技能槽位，避免切换槽位重复读分片。 */
const heroSkillMetaCache = new Map<string, readonly HeroSkillSlotMeta[]>();

/** 生成缓存键。@param heroId 式神编号。@param awake 是否觉醒。@returns 唯一键。 */
function cacheKey(heroId: number, awake: boolean): string {
  return `${heroId}:${awake ? 1 : 0}`;
}

/**
 * 异步加载并缓存指定式神的真实技能槽位元数据（供检查器与切换式神时复用）。
 * @param heroId 式神编号。
 * @param awake 是否处于觉醒态。
 * @returns 解析后的真实技能槽位数组。
 */
export async function loadHeroSkillMeta(
  heroId: number | null,
  awake: boolean,
): Promise<readonly HeroSkillSlotMeta[]> {
  if (heroId === null) return [];
  const key = cacheKey(heroId, awake);
  const cached = heroSkillMetaCache.get(key);
  if (cached) return cached;
  const rawSkills = await getHeroSkills({ heroId, awake: awake ? 1 : 0 });
  const resolved = resolveHeroSkillSlots(heroId, awake, rawSkills);
  heroSkillMetaCache.set(key, resolved);
  return resolved;
}

/**
 * 在式神检查器中订阅当前式神与觉醒态对应的真实技能槽位列表。
 * @param heroId 当前槽位式神编号（可为空）。
 * @param awake 当前槽位是否处于觉醒态。
 * @returns 技能槽位元数据及加载状态（缓存命中时零异步闪烁）。
 */
export function useHeroSkillMeta(
  heroId: number | null,
  awake: boolean,
): { readonly slots: readonly HeroSkillSlotMeta[]; readonly loading: boolean } {
  const key = heroId !== null ? cacheKey(heroId, awake) : null;
  const cached = key ? heroSkillMetaCache.get(key) : undefined;
  const [loaded, setLoaded] = useState<{
    readonly key: string;
    readonly slots: readonly HeroSkillSlotMeta[];
  } | null>(null);

  useEffect(() => {
    if (heroId === null || !key || heroSkillMetaCache.has(key)) return;
    let active = true;
    void loadHeroSkillMeta(heroId, awake)
      .then((slots) => {
        if (active) setLoaded({ key, slots });
      })
      .catch(() => {
        if (active) setLoaded({ key, slots: [] });
      });
    return () => {
      active = false;
    };
  }, [heroId, awake, key]);

  if (!key) return { slots: [], loading: false };
  if (cached) return { slots: cached, loading: false };
  if (loaded?.key === key) return { slots: loaded.slots, loading: false };
  return { slots: [], loading: true };
}

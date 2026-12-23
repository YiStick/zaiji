/**
 * @file 六位阴阳师与英杰的类型编号、所属分组及对应御灵。
 */
import type { CharacterRecord } from '../../shared/types/character-types';
import { roleCatalog as roles } from '../../shared/catalog/role-catalog';

/**
 * spiritNames：御灵类型编号与名称的对应表，用于排除独立御灵记录。
 */
const spiritNames = new Map<number | string, string>(
  [...roles.values()].map((role) => [role.spiritId, role.spiritName]),
);

/**
 * 将角色记录分为式神、阴阳师和英杰，并为后两类关联御灵等级。
 * @param heroes 游戏读取的角色实例列表。
 * @returns 分别包含式神、阴阳师和英杰的列表。
 */
export function splitCharacters(heroes?: CharacterRecord[] | null): {
  heroes: CharacterRecord[];
  onmyoji: CharacterRecord[];
  champions: CharacterRecord[];
} {
  /**
   * lists：按角色类别归集的结果。
   */
  const lists: {
    heroes: CharacterRecord[];
    onmyoji: CharacterRecord[];
    champions: CharacterRecord[];
  } = { heroes: [], onmyoji: [], champions: [] };
  if (!Array.isArray(heroes)) return lists;
  /**
   * hero 是当前记录；role 是该类型对应的主角配置。
   */
  for (const hero of heroes) {
    /** role 是当前角色对应的主角配置。 */
    const role = roles.get(hero.heroId);
    if (role && hero.name === role.name) {
      /**
       * spirits：类型与名称均匹配的御灵；只有唯一匹配时才显示等级。
       */
      const spirits = heroes.filter(
        (item) => item.heroId === role.spiritId && item.name === role.spiritName,
      );
      lists[role.group].push({
        ...hero,
        spiritName: role.spiritName,
        spiritLevel: spirits.length === 1 ? spirits[0].level : null,
      });
    } else if (spiritNames.get(hero.heroId) !== hero.name) {
      lists.heroes.push(hero);
    }
  }
  return lists;
}

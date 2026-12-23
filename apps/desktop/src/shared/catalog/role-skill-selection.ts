/**
 * @file 映射阴阳师和英杰的实际技能等级及对应的参考资料。
 */
import type { DisplaySkill, SkillDetail, SkillNames, SkillRecord } from './skill-model.ts';

/**
 * 将账号角色技能与参考资料对应。
 * @param row 读取到的角色及其技能。
 * @param details 按角色和技能复合编号建立的资料索引。
 * @param names 按角色及技能编号索引的名称。
 * @returns 技能列表，未读取时返回空值。
 */
export function selectRoleSkills(
  row: { heroId: number | string; skills?: SkillRecord[] | null },
  details: Map<string, SkillDetail>,
  names: SkillNames,
): DisplaySkill[] | null {
  if (!Array.isArray(row.skills)) return null;
  /**
   * roleId 用于限定技能所属角色，避免相同编号匹配到其他资料。
   */
  const roleId = String(row.heroId);
  return row.skills.map((record) => {
    /**
     * id 和 level 来自同一个账号实例；未读取等级保持未知。
     */
    const id = String(record.skill_id);
    const level = Number(record.level) > 0 ? Number(record.level) : null;
    const detail = details.get(`${roleId}:${id}`);
    return {
      id,
      level,
      noLevel: detail?.ungradable === true,
      name: detail?.name || names[roleId]?.[id],
      detail,
    };
  });
}

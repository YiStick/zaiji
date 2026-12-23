/**
 * @file 加载六位阴阳师与英杰的技能说明和可用图标。
 */
import { selectRoleSkills } from './role-skill-selection';
import { skillCatalog as names } from './skill-catalog';
import type { SkillDetail, SkillRecord } from './skill-model';

/**
 * shards 为按文件长度拆分的角色技能资料。
 */
const shards = import.meta.glob<Array<SkillDetail & { heroId: string; id: string }>>(
  './data/role-skill-details/*.json',
  { eager: true, import: 'default' },
);
/**
 * details 以角色编号和技能编号组成复合索引。
 */
const details = new Map(
  Object.values(shards)
    .flat()
    .map((item) => [`${item.heroId}:${item.id}`, item]),
);

/**
 * 为角色关联技能参考资料。
 * @param row 读取到的阴阳师或英杰实例。
 * @returns 用于通用技能组件的记录。
 */
export function getRoleSkills(row: { heroId: number | string; skills?: SkillRecord[] | null }) {
  return selectRoleSkills(row, details, names);
}

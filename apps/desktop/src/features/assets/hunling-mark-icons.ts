/** @file 将契灵术印关联到对应阴阳师或英杰的技能图标。 */
import type { SkillDetail } from '../../shared/catalog/skill-model';

/** 术印按编号排列；每组技能编号对应游戏资料中的角色技能。 */
const roleGroups = [
  { role: 10, skills: [1003, 1009, 1011, 1026, 1005, 1004, 9001, 1008] },
  { role: 11, skills: [1101, 1102, 1111, 1104, 1105, 1103, 1107, 9011] },
  { role: 13, skills: [1301, 1302, 1303, 1304, 1305, 9031, 9032, 9033] },
  { role: 12, skills: [1201, 1202, 1203, 1204, 1205, 1206, 1207, 9021] },
  { role: 15, skills: [1501, 1502, 1504, 1503, 1507, 1506, 1508, null] },
  { role: 16, skills: [1601, 1602, 1603, 1604, 1605, 1606, 1607, 1608] },
];
/** 角色技能资料按角色和技能编号索引；没有可核实图标时显示占位。 */
const files = import.meta.glob<SkillDetail[]>(
  '../../shared/catalog/data/role-skill-details/*.json',
  { eager: true, import: 'default' },
);
/** detailIndex 按游戏角色编号与技能编号索引。 */
const detailIndex = new Map(
  Object.values(files)
    .flat()
    .map((item) => [`${item.heroId}:${item.id}`, item]),
);
/** 术印组对应的角色名称。 */
const roleNames: Record<string, string> = {
  '1': '晴明',
  '2': '神乐',
  '3': '源博雅',
  '4': '八百比丘尼',
  '5': '源赖光',
  '6': '藤原道长',
};

/**
 * 获取术印对应的角色技能图标。
 * @param id 游戏术印编号。
 * @returns 已核对的图标路径或空值。
 */
export function markIcon(id: unknown): string | null {
  /** number、group 和 skill 分别是术印编号、角色组及技能编号。 */
  const number =
    typeof id === 'number' ? id : typeof id === 'string' && /^\d+$/.test(id) ? Number(id) : 0;
  if (!Number.isInteger(number) || number < 1 || number > 48) return null;
  const group = roleGroups[Math.floor((number - 1) / 8)];
  const skill = group.skills[(number - 1) % 8];
  return skill == null ? null : (detailIndex.get(`${group.role}:${skill}`)?.icon ?? null);
}

/**
 * 获取术印组对应的角色名称。
 * @param id 游戏读取的术印组编号。
 * @returns 已核对的角色名称或未知提示。
 */
export function markRole(id: unknown): string {
  return roleNames[String(id)] ?? '角色未识别';
}

/**
 * @file 按真实觉醒状态和账号技能等级选择式神技能资料。
 */
import type {
  DisplaySkill,
  SkillDetail,
  SkillHeroCatalog,
  SkillHeroRow,
  SkillNames,
} from './skill-model.ts';
import { UR_LINK_ICON, UR_LINK_SKILLS } from './ur-link-skills.ts';

/**
 * 按式神和真实觉醒状态查找技能。
 * @param skills 按式神编号归集的技能资料。
 * @param heroes 按式神编号归集的图鉴资料。
 * @param heroId 式神编号。
 * @param id 技能编号。
 * @param awake 游戏读取的觉醒标记。
 * @param noAwakening 是否为无需区分觉醒的稀有度。
 * @returns 匹配的技能资料，缺失时返回 undefined。
 */
function findSkill(
  skills: Map<string, SkillDetail[]>,
  heroes: Map<string, SkillHeroCatalog>,
  heroId: string | number,
  id: string | number,
  awake?: number | null,
  noAwakening = false,
): SkillDetail | undefined {
  /**
   * candidates 为该式神该技能的所有觉醒版本。
   */
  const candidates = (skills.get(String(heroId)) || []).filter((item) => item.id === String(id));
  if (awake === 0 || awake === 1) {
    return (
      candidates.find((item) => item.awakened === Boolean(awake)) ||
      (noAwakening && candidates.length === 1 ? candidates[0] : undefined)
    );
  }
  return (
    candidates.find((item) => item.awakened === heroes.get(String(heroId))?.awakened) ||
    candidates[0]
  );
}

/**
 * 按图鉴技能次序排列已有记录；缺少排序资料的技能保留读取顺序并排在后面。
 * @param records 待展示的技能列表。
 * @param catalogSkills 图鉴中按顺序列出的技能。
 * @returns 按图鉴顺序排列的新列表。
 */
function orderSkills(
  records: DisplaySkill[],
  catalogSkills?: SkillHeroCatalog['skills'],
): DisplaySkill[] {
  if (!Array.isArray(catalogSkills)) return records;
  /**
   * positions 记录每个图鉴技能的位置，避免按技能编号推断顺序。
   */
  const positions = new Map(catalogSkills.map((skill, index) => [String(skill.id), index]));
  return records
    .slice()
    .sort(
      (left, right) =>
        (positions.get(left.id) ?? Number.MAX_SAFE_INTEGER) -
        (positions.get(right.id) ?? Number.MAX_SAFE_INTEGER),
    );
}

/**
 * 为式神选择真实等级、技能参考资料与展示次序。
 * @param row 式神汇总行。
 * @param skills 按式神编号归集的技能资料。
 * @param heroes 按式神编号归集的图鉴资料。
 * @param names 按角色及技能编号索引的名称。
 * @returns 展示技能列表；没有记录时返回空值。
 */
export function selectHeroSkills(
  row: SkillHeroRow,
  skills: Map<string, SkillDetail[]>,
  heroes: Map<string, SkillHeroCatalog>,
  names: SkillNames,
): DisplaySkill[] | null {
  if (row.rarity === '素材') return [];
  /**
   * records 为账号实例技能或未持有式神的图鉴技能；link 为已确认的 UR 联结资料。
   */
  const records = (row.count ?? 0) > 0 ? row.skills : heroes.get(String(row.heroId))?.skills;
  const link = row.rarity === 'UR' ? UR_LINK_SKILLS[String(row.heroId)] : null;
  if (!Array.isArray(records)) return null;
  /**
   * result 保存可升级技能；联结技能从原始列表中合并成一项。
   */
  const result = orderSkills(
    records
      .filter((record) => !link || !link.aliases.includes(String(record.skill_id ?? record.id)))
      .map((record) => {
        /**
         * id 和 level 是真实技能编号和账号等级，未持有时等级为空。
         */
        const id = String(record.skill_id ?? record.id);
        const level = (row.count ?? 0) > 0 ? Number(record.level) || null : null;
        return {
          id,
          level,
          unowned: row.count === 0,
          name: record.name || names[String(row.heroId)]?.[id],
          detail: findSkill(
            skills,
            heroes,
            row.heroId,
            id,
            row.awake,
            ['UR', 'SP'].includes(row.rarity ?? ''),
          ),
        };
      }),
    heroes.get(String(row.heroId))?.skills,
  );
  if (link) {
    /**
     * original 为已读取或图鉴中的联结技能详情；缺少时使用人工核验的资料。
     */
    const original = findSkill(skills, heroes, row.heroId, link.id, row.awake, true);
    const detail = original || {
      name: link.name,
      levels: [{ level: 1, description: link.description, cost: 0 }],
      effects: {},
    };
    result.push({
      id: link.id,
      name: link.name,
      level: null,
      link: true,
      targets: link.targets,
      detail: { ...detail, type: '联结', icon: UR_LINK_ICON },
    });
  }
  return result;
}

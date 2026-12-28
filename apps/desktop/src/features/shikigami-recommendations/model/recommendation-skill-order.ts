/**
 * @file 账号快照式神索引构建与按图鉴顺序提取技能等级的纯辅助模块。
 */
import { roleCatalog } from '../../../shared/catalog/role-catalog';
import type { SkillHeroCatalog } from '../../../shared/catalog/skill-model';
import type { AccountSnapshot } from '../../../shared/types/account-types';
import type { CharacterRecord } from '../../../shared/types/character-types';

/** 阴阳师与英杰的类型编号集合，索引式神库存时予以排除。 */
const excludedRoleIds = new Set<string>([...roleCatalog.keys()].map((id) => String(id)));

/** 御灵类型编号与名称映射，用于排除独立御灵记录而不误伤省略 name 的式神实例。 */
const spiritNamesById = new Map<string, string>(
  [...roleCatalog.values()].map((role) => [String(role.spiritId), role.spiritName]),
);

/** 仅加载轻量的图鉴技能顺序分片，不加载技能正文描述，避免页面体积膨胀。 */
const heroSkillShards = import.meta.glob<Array<SkillHeroCatalog & { heroId: string }>>(
  '../../../shared/catalog/data/skill-details/heroes-*.json',
  { eager: true, import: 'default' },
);

/** 按式神编号索引的图鉴技能槽位顺序表，避免技能编号顺序与槽位顺序不一致。 */
const catalogSkillOrderByHeroId = new Map<string, readonly string[]>();
for (const record of Object.values(heroSkillShards).flat()) {
  if (Array.isArray(record.skills)) {
    catalogSkillOrderByHeroId.set(
      String(record.heroId),
      record.skills.map((skill) => String(skill.id ?? skill.skill_id ?? '')).filter(Boolean),
    );
  }
}

/** 账号快照预处理后的式神索引，避免对 78 位式神重复遍历快照列表。 */
export interface AccountHeroIndex {
  /** 按式神类型编号归集的真实式神实例（已排除阴阳师、英杰与御灵）。 */
  readonly heroesById: ReadonlyMap<string, readonly CharacterRecord[]>;
  /** 游戏历史收录的式神类型编号集合；旧快照未提供该字段时保持 null。 */
  readonly collectedIds: ReadonlySet<string> | null;
}

/**
 * 解析正整数值，缺失或非法值统一返回 null。
 * @param value 快照中的未知等级或星级字段。
 * @returns 正整数或 null。
 */
export function parsePositiveInt(value: unknown): number | null {
  /** parsed 将数字或数字字符串安全转为数值并验证正整数边界。 */
  const parsed =
    typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

/**
 * 判断快照是否包含可用的式神列表，并构建按式神编号分组的索引。
 * @param snapshot 当前账号快照，未读取或缺失 heroes 时返回 null。
 * @returns 预处理后的账号式神索引，或 null。
 */
export function buildAccountHeroIndex(
  snapshot: AccountSnapshot | null | undefined,
): AccountHeroIndex | null {
  if (!snapshot || Boolean(snapshot.errors?.heroes) || !Array.isArray(snapshot.heroes)) return null;
  /** heroesById 过滤主角阴阳师、英杰及独立御灵记录，同时兼容省略 name 字段的式神记录。 */
  const heroesById = new Map<string, CharacterRecord[]>();
  for (const hero of snapshot.heroes) {
    /** key 统一按字符串编号索引，兼容数字与字符串 heroId。 */
    const key = String(hero.heroId);
    if (excludedRoleIds.has(key)) continue;
    if (spiritNamesById.has(key) && hero.name === spiritNamesById.get(key)) continue;
    const list = heroesById.get(key) ?? [];
    list.push(hero);
    heroesById.set(key, list);
  }
  const collectedIds =
    !snapshot.errors?.collected_hero_ids && Array.isArray(snapshot.collected_hero_ids)
      ? new Set(snapshot.collected_hero_ids.map((id) => String(id)))
      : null;
  return { heroesById, collectedIds };
}

/**
 * 按图鉴技能顺序提取单个式神实例的真实技能等级数组。
 * @param hero 账号式神实例。
 * @param heroId 式神类型编号。
 * @returns 有效技能等级数组；缺失或存在无法解析的技能等级时返回 null。
 */
export function extractOrderedSkillLevels(
  hero: CharacterRecord,
  heroId: string,
): readonly number[] | null {
  if (!Array.isArray(hero.skills) || hero.skills.length === 0) return null;
  /** catalogOrder 优先使用本地图鉴槽位顺序；未命中时回退至实例 selectedSkillIds。 */
  const catalogOrder = catalogSkillOrderByHeroId.get(heroId);
  const hasCatalogMatch =
    catalogOrder !== undefined &&
    hero.skills.some((skill) => catalogOrder.includes(String(skill.skill_id ?? skill.id ?? '')));
  const orderIds = hasCatalogMatch
    ? catalogOrder
    : Array.isArray(hero.selectedSkillIds) && hero.selectedSkillIds.length > 0
      ? hero.selectedSkillIds.map((id) => String(id))
      : null;
  const orderedSkills = orderIds
    ? hero.skills.slice().sort((left, right) => {
        /** leftIndex 与 rightIndex 按目标顺序定位，未列出的技能保留在末尾。 */
        const leftId = String(left.skill_id ?? left.id ?? '');
        const rightId = String(right.skill_id ?? right.id ?? '');
        const leftIndex = orderIds.indexOf(leftId);
        const rightIndex = orderIds.indexOf(rightId);
        return (leftIndex >= 0 ? leftIndex : 999) - (rightIndex >= 0 ? rightIndex : 999);
      })
    : hero.skills;
  /** levels 逐项校验正整数，任一技能等级缺失或非法时整体视为未知。 */
  const levels: number[] = [];
  for (const skill of orderedSkills) {
    const level = parsePositiveInt(skill.level);
    if (level === null) return null;
    levels.push(level);
  }
  return levels.length > 0 ? levels : null;
}

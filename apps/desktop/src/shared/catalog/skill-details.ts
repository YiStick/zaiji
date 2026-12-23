/**
 * @file 按式神加载技能详情，保留原有觉醒、等级和图鉴顺序的选择规则。
 */
import index from 'virtual:hero-skill-index';
import type { HeroSkillDetail } from './hero-skill-loader';
import { createHeroSkillLoader } from './hero-skill-loader';
import { skillCatalog as names } from './skill-catalog';
import type { DisplaySkill, SkillHeroCatalog, SkillHeroRow } from './skill-model';
import { selectHeroSkills } from './skill-selection';

/**
 * heroShards 是轻量图鉴顺序资料；skillShards 只保存按需导入函数，不提前加载正文。
 */
const heroShards = import.meta.glob<Array<SkillHeroCatalog & { heroId: string }>>(
  './data/skill-details/heroes-*.json',
  { eager: true, import: 'default' },
);
const skillShards = import.meta.glob<HeroSkillDetail[]>('./data/skill-details/skills-*.json', {
  import: 'default',
});
/**
 * heroes 按式神编号保存图鉴技能列表；loadDetails 缓存实际请求的详情分片。
 */
const heroes = new Map<string, SkillHeroCatalog>();
for (const record of Object.values(heroShards).flat()) heroes.set(record.heroId, record);
const loadDetails = createHeroSkillLoader(index, skillShards);

/**
 * 为式神汇总行选择技能资料。
 * @param row 式神汇总行。
 * @returns 加载后的真实技能等级和参考资料；未知式神保留原有缺失状态。
 */
export async function getHeroSkills(row: SkillHeroRow): Promise<DisplaySkill[] | null> {
  if (row.rarity === '素材') return [];
  /** details 只包含当前式神资料，skills 延续选择函数既有的编号索引接口。 */
  const details = await loadDetails(row.heroId);
  const skills = new Map([[String(row.heroId), details]]);
  return selectHeroSkills(row, skills, heroes, names);
}

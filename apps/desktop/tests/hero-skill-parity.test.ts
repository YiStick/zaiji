/** @file 将按需加载结果与全量原始资料对照，验证技能顺序、觉醒版本及真实等级一致。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { skillCatalog as names } from '../src/shared/catalog/skill-catalog';
import { getHeroSkills } from '../src/shared/catalog/skill-details';
import type {
  SkillDetail,
  SkillHeroCatalog,
  SkillHeroRow,
} from '../src/shared/catalog/skill-model';
import { selectHeroSkills } from '../src/shared/catalog/skill-selection';

/** directory 是原始参考资料；heroes/skills 重建优化前全量加载的对照数据。 */
const directory = 'src/shared/catalog/data/skill-details';
const heroes = new Map<string, SkillHeroCatalog>();
const skills = new Map<string, SkillDetail[]>();
for (const file of readdirSync(directory)
  .filter((name) => name.endsWith('.json'))
  .sort()) {
  if (file.startsWith('heroes-')) {
    /** records 是原始图鉴资料，列表顺序与优化前一致。 */
    const records = JSON.parse(readFileSync(join(directory, file), 'utf8')) as (SkillHeroCatalog & {
      heroId: string;
    })[];
    for (const record of records) heroes.set(record.heroId, record);
  } else if (file.startsWith('skills-')) {
    /** records 是原始技能的全部觉醒版本，保留每份资料的顺序。 */
    const records = JSON.parse(readFileSync(join(directory, file), 'utf8')) as (SkillDetail & {
      heroId: string;
    })[];
    for (const record of records) {
      if (!skills.has(record.heroId)) skills.set(record.heroId, []);
      skills.get(record.heroId)?.push(record);
    }
  }
}

it('全部式神在未持有及两种觉醒标记下与原有选择规则一致', async () => {
  for (const [heroId, catalog] of heroes) {
    /** records 模拟同一实例中的实际技能等级；rows 覆盖三种展示条件。 */
    const records = catalog.skills?.map((skill, index) => ({
      skill_id: skill.id,
      level: index + 1,
    }));
    const rows: SkillHeroRow[] = [
      { heroId, count: 0 },
      { heroId, count: 1, awake: 0, skills: records },
      { heroId, count: 1, awake: 1, skills: records },
    ];
    for (const row of rows)
      expect(await getHeroSkills(row)).toEqual(selectHeroSkills(row, skills, heroes, names));
  }
}, 20000);

it('保留 UR 联结、SP 单版本和未知编号的边界，不虚构资料或账号等级', async () => {
  /** rows 覆盖两个 UR、一个 SP、未知式神及不需要加载技能的素材。 */
  const rows: SkillHeroRow[] = [
    { heroId: 611, rarity: 'UR', count: 1, awake: 1, skills: [{ skill_id: 6111, level: 3 }] },
    { heroId: 593, rarity: 'UR', count: 0 },
    { heroId: 607, rarity: 'SP', count: 1, awake: 1, skills: [{ skill_id: 6071, level: 5 }] },
    { heroId: 999999, count: 1, skills: [{ skill_id: 9999991, level: 2 }] },
    { heroId: 499, rarity: '素材' },
  ];
  for (const row of rows)
    expect(await getHeroSkills(row)).toEqual(selectHeroSkills(row, skills, heroes, names));
});

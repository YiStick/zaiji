/** @file 逐项核对本地正文、升级与变化技能和已保存的官网响应，防止同步遗漏或错配觉醒。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import type { SkillDetail } from '../src/shared/catalog/skill-model';
import {
  loadOfficialSources,
  officialRelatedSkills,
  officialUpgrades,
} from '../tools/skill-reference/official-source';

it('全部本地技能保留官网基础正文和独立升级，接口未提供的 UR 联结保持原有资料', () => {
  /** sources 校验所有原始响应哈希；directory 是客户端实际加载的数据。 */
  const sources = loadOfficialSources('references/official-skills/2026-11-07');
  const directory = 'src/shared/catalog/data/skill-details';
  const heroes = new Set<string>();
  const unmatched: string[] = [];
  let matched = 0;
  for (const file of readdirSync(directory).filter((name) => /^skills-\d+\.json$/.test(name))) {
    /** records 是生产使用的分片，不用测试替身代替。 */
    const records = JSON.parse(readFileSync(join(directory, file), 'utf8')) as SkillDetail[];
    for (const detail of records) {
      /** skills 合并觉醒增量，source 为同式神同编号的官网技能。 */
      const skills =
        sources.get(`${detail.heroId}:${Number(detail.awakened)}`) ??
        sources.get(`${detail.heroId}:0`);
      const source = skills?.get(detail.id ?? '');
      if (!source) {
        unmatched.push(`${detail.heroId}:${detail.id}`);
        expect(detail.levels?.[0]?.description).toBeTruthy();
        continue;
      }
      heroes.add(detail.heroId!);
      matched++;
      expect(detail.baseDescription).toBe(source.normaldesc);
      expect(detail.levels?.every((level) => level.description === undefined)).toBe(true);
      expect(
        detail.levels
          ?.filter((level) => level.level > 1)
          .map(({ level, upgrade }) => ({ level, upgrade })),
      ).toEqual(officialUpgrades(source));
      for (const extra of officialRelatedSkills(source)) {
        /** effect 使用路径区分同编号的不同变化阶段。 */
        const effect = detail.effects?.[extra.key];
        expect(effect?.description).toBe(extra.skill.normaldesc);
        expect(effect?.upgrades).toEqual(
          Object.fromEntries(
            officialUpgrades(extra.skill).map((item) => [item.level, item.upgrade]),
          ),
        );
      }
      /** 蟹姬等引用其他技能时，关联说明同样不能停留在过期的等级正文。 */
      for (const [key, effect] of Object.entries(detail.effects ?? {})) {
        /** match 和 reference 仅核对官网确实提供的同式神关联技能。 */
        const match = /^skill:(\d+):\d+$/.exec(key);
        const reference = match ? skills?.get(match[1]) : undefined;
        if (reference) expect(effect.description).toBe(reference.normaldesc);
      }
    }
  }
  expect(sources.size).toBe(471);
  expect(heroes.size).toBe(277);
  expect(matched).toBe(1230);
  expect(unmatched.sort()).toEqual(['611:6114', '611:6115']);
});

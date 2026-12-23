/**
 * @file 验证呱式神独立分类，并保留图鉴中的技能资料。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';
import type { SkillDetail, SkillHeroCatalog } from '../src/shared/catalog/skill-model.ts';
import { selectHeroSkills } from '../src/shared/catalog/skill-selection.ts';

test('呱和 N 与游戏图鉴数量一致，呱式神可以展示技能', () => {
  /**
   * catalog 为式神资料，heroes 和 details 为游戏技能参考分片。
   */
  const catalogDir = 'src/shared/catalog/data/shikigami-catalog';
  const detailDir = 'src/shared/catalog/data/skill-details';
  const catalog: Record<string, { rarity: string }> = Object.assign(
    {},
    ...readdirSync(catalogDir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => JSON.parse(readFileSync(join(catalogDir, name), 'utf8'))),
  );
  const heroes = readdirSync(detailDir)
    .filter((name) => name.startsWith('heroes-'))
    .flatMap(
      (name) =>
        JSON.parse(readFileSync(join(detailDir, name), 'utf8')) as (SkillHeroCatalog & {
          heroId: string;
        })[],
    );
  const details = readdirSync(detailDir)
    .filter((name) => name.startsWith('skills-'))
    .flatMap((name) => JSON.parse(readFileSync(join(detailDir, name), 'utf8')) as SkillDetail[]);
  assert.equal(Object.values(catalog).filter((row) => row.rarity === '呱').length, 17);
  assert.equal(Object.values(catalog).filter((row) => row.rarity === 'N').length, 13);
  /**
   * gua 是御馔津呱的图鉴技能，结果不应该被当成没有技能的素材。
   */
  const gua = heroes.find((row) => row.heroId === '430');
  assert.ok(gua);
  const result = selectHeroSkills(
    { heroId: 430, rarity: '呱', count: 0 },
    new Map([['430', details.filter((row) => row.heroId === '430')]]),
    new Map([['430', gua]]),
    {},
  );
  assert.ok(result);
  assert.equal(result.length, 2);
  assert.ok(result.every((skill) => skill.detail?.icon));
});

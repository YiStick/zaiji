/** @file 验证官方等级资料覆盖量、逐文件哈希、分片完整性及默认面板一致性。 */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeTable } from '../../src/features/soul-calculator/hero-panels/panel-data.ts';
import type { HeroReference } from '../../src/features/soul-calculator/hero-panels/panel-data.ts';

/** 校验完整离线资料。@param directory 资料根目录。@returns 已验证式神、形态和面板数量。 */
export function verifyHeroPanels(directory = 'src/features/soul-calculator/hero-panels') {
  /** 读取对象仅用于断言；所有实际面板还须经过运行时解码。 */
  const root = resolve(directory);
  const manifest = JSON.parse(readFileSync(resolve(root, 'source/manifest.json'), 'utf8')) as {
    heroes: number;
    tables: number;
    points: number;
    expected: number;
    complete: boolean;
  };
  assert(manifest.complete && manifest.points === manifest.expected, '属性资料尚未采集完整');
  const heroes = readdirSync(resolve(root, 'index'))
    .filter((name) => /^heroes-\d+\.json$/.test(name))
    .flatMap(
      (name) => JSON.parse(readFileSync(resolve(root, 'index', name), 'utf8')) as HeroReference[],
    );
  const hashes = readdirSync(resolve(root, 'source'))
    .filter((name) => /^hashes-\d+\.json$/.test(name))
    .flatMap(
      (name) =>
        JSON.parse(readFileSync(resolve(root, 'source', name), 'utf8')) as {
          file: string;
          sha256: string;
          responsesSha256: string;
        }[],
    );
  assert.equal(heroes.length, manifest.heroes);
  assert.equal(new Set(heroes.map((hero) => hero.id)).size, heroes.length, '式神编号重复');
  assert.equal(new Set(heroes.map((hero) => hero.name)).size, heroes.length, '式神名称重复');
  assert.equal(hashes.length, manifest.tables);
  const expectedFiles = heroes
    .flatMap((hero) => [`${hero.id}-0.json`, ...(hero.canAwaken ? [`${hero.id}-1.json`] : [])])
    .sort();
  assert.deepEqual(
    readdirSync(resolve(root, 'data')).sort(),
    expectedFiles,
    '等级表遗漏或混入旧资料',
  );
  assert.deepEqual(hashes.map((item) => item.file).sort(), expectedFiles, '分片哈希遗漏或重复');
  let points = 0;
  for (const item of hashes) {
    assert(/^[a-f0-9]{64}$/.test(item.responsesSha256), '原始响应摘要缺失');
    const text = readFileSync(resolve(root, 'data', item.file), 'utf8');
    assert(text.trimEnd().split('\n').length <= 200, '逐点表超过 200 行');
    assert.equal(
      createHash('sha256').update(text).digest('hex'),
      item.sha256,
      `资料被改动：${item.file}`,
    );
    const [id, awake] = item.file.slice(0, -5).split('-');
    const table = decodeTable(JSON.parse(text), id, awake === '1');
    assert(table, `不完整或非法的等级表：${item.file}`);
    points += table.stars.reduce((sum, levels) => sum + levels.length, 0);
    const hero = heroes.find((entry) => entry.id === id)!;
    assert.equal(hero.canAwaken, ['R', 'SR', 'SSR'].includes(hero.rarity));
    if (hero.canAwaken === (awake === '1'))
      assert.deepEqual(hero.panel, table.stars[4][39], '默认面板与等级表不一致');
  }
  assert.equal(points, manifest.points);
  return { heroes: heroes.length, tables: hashes.length, points };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  console.info(JSON.stringify(verifyHeroPanels()));

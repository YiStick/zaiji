/** @file 将逐点官方响应转换为离线分片；默认拒绝不完整资料，临时预览需显式 --partial。 */
import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { decodePanel } from '../../src/features/soul-calculator/hero-panels/panel-data.ts';
import type {
  HeroReference,
  PanelValues,
} from '../../src/features/soul-calculator/hero-panels/panel-data.ts';

/** 命令行要求原始官网名单和断点记录，输出固定在项目资料目录。 */
const [listPath, journalPath, mode] = process.argv.slice(2);
assert(
  listPath && journalPath,
  '用法：node tools/hero-panels/generate.ts <官方名单.json> <逐点记录.jsonl> [--partial]',
);
const partial = mode === '--partial';
const root = resolve('src/features/soul-calculator/hero-panels');
const listText = readFileSync(listPath, 'utf8');
const official = JSON.parse(listText) as {
  success: boolean;
  data: Record<string, { name: string; rarity: number }>;
};
assert(official.success && Object.keys(official.data).length > 0, '名单无效');
/** 名称按官网编号关联本地图鉴，补全联动全名。 */
const collaborations = JSON.parse(
  readFileSync('src/shared/catalog/data/collaborations.json', 'utf8'),
) as Record<string, string>;
const names = ['未知', 'N', 'R', 'SR', 'SSR', 'SP', 'UR'];
const points = new Map<string, { values: PanelValues; sha256: string }>();
for (const line of readFileSync(journalPath, 'utf8').split('\n').filter(Boolean)) {
  const item = JSON.parse(line) as { key: string; values: PanelValues; sha256: string };
  assert(/^\d+:[01]:[2-6]:\d+$/.test(item.key) && decodePanel(item.values), '非法面板记录');
  assert(/^[a-f0-9]{64}$/.test(item.sha256), '缺少原始响应哈希');
  const previous = points.get(item.key);
  if (previous) assert.deepEqual(previous.values, item.values, `同一面板响应不一致：${item.key}`);
  points.set(item.key, item);
}
/** 默认索引、分片哈希和期望覆盖量分别统计，不能以请求数量代替完整性。 */
const index: HeroReference[] = [];
const hashes: { file: string; sha256: string; responsesSha256: string }[] = [];
let expected = 0;
let actual = 0;
for (const [id, hero] of Object.entries(official.data)) {
  assert(typeof hero.name === 'string' && names[hero.rarity], '未知式神元数据');
  const canAwaken = [2, 3, 4].includes(hero.rarity);
  const preferred = points.get(`${id}:${canAwaken ? 1 : 0}:6:40`);
  if (preferred)
    index.push({
      id,
      name: collaborations[id] ?? hero.name,
      rarity: names[hero.rarity],
      canAwaken,
      panel: preferred.values,
    });
  else assert(partial, `缺少默认面板：${id}`);
  for (const awake of [0, ...(canAwaken ? [1] : [])]) {
    /** 每个星级从一级开始，最大等级由星级决定。 */
    const stars: PanelValues[][] = [];
    const responseHashes: string[] = [];
    let complete = true;
    for (let star = 2; star <= 6; star++) {
      const levels: PanelValues[] = [];
      for (let level = 1; level <= star * 5 + 10; level++) {
        expected++;
        const point = points.get(`${id}:${awake}:${star}:${level}`);
        if (point) {
          actual++;
          levels.push(point.values);
          responseHashes.push(point.sha256);
        } else complete = false;
      }
      stars.push(levels);
    }
    if (!complete) {
      assert(partial, `缺少等级面板：${id}:${awake}`);
      continue;
    }
    /** 一行一个八项面板，明确保留每个星级边界，文件不超过 200 行。 */
    const text =
      `{\n  "id": "${id}",\n  "awake": ${!!awake},\n  "stars": [\n` +
      stars
        .map(
          (levels) =>
            '    [\n' +
            levels.map((values) => '      ' + JSON.stringify(values)).join(',\n') +
            '\n    ]',
        )
        .join(',\n') +
      '\n  ]\n}\n';
    const file = `${id}-${awake}.json`;
    mkdirSync(resolve(root, 'data'), { recursive: true });
    writeFileSync(resolve(root, 'data', file), text);
    hashes.push({
      file,
      sha256: createHash('sha256').update(text).digest('hex'),
      responsesSha256: createHash('sha256').update(responseHashes.join('\n')).digest('hex'),
    });
  }
}
/** 一行一项的索引及哈希清单按最多 100 项拆分。 */
for (const [folder, prefix, rows] of [
  ['index', 'heroes', index],
  ['source', 'hashes', hashes],
] as const) {
  mkdirSync(resolve(root, folder), { recursive: true });
  for (let offset = 0; offset < rows.length; offset += 100)
    writeFileSync(
      resolve(root, folder, `${prefix}-${offset / 100}.json`),
      '[\n' +
        rows
          .slice(offset, offset + 100)
          .map((row) => '  ' + JSON.stringify(row))
          .join(',\n') +
        '\n]\n',
    );
}
const manifest = {
  source: 'https://yys.163.com/shishen/',
  api: 'https://g37simulator.webapp.163.com/get_hero_attr',
  collectedAt: new Date().toISOString(),
  heroes: index.length,
  tables: hashes.length,
  points: actual,
  expected,
  complete: actual === expected && index.length === Object.keys(official.data).length,
  officialListSha256: createHash('sha256').update(listText).digest('hex'),
  tuple: ['attack', 'hp', 'defense', 'speed', 'crit', 'critDamage', 'effectHit', 'effectResist'],
};
writeFileSync(resolve(root, 'source/manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.info(JSON.stringify(manifest));

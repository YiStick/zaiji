/**
 * @file 校验 Wiki 技能图标的来源记录、本地文件和技能资料之间的对应关系。
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

/** 素材来源、式神图鉴和技能详情测试中使用的字段。 */
interface TestRecord {
  /** 式神类型编号。 */
  heroId: string;
  /** 式神名称。 */
  hero: string;
  /** 技能编号。 */
  id: string;
  /** 来源记录中的技能编号。 */
  skillId: string;
  /** 技能名称。 */
  name: string;
  /** 来源记录中的技能名称。 */
  skillName: string;
  /** 技能图标路径。 */
  icon: string;
  /** 来源记录中的本地图片路径。 */
  local: string;
  /** 图片校验值。 */
  sha256: string;
  /** 对照截图路径。 */
  screenshot: string;
  /** 图鉴技能列表。 */
  skills: { id: string }[];
}

/**
 * sourceDir 与 detailDir 分别是来源索引和技能资料分片目录。
 */
const sourceDir = 'docs/image-sources';
const detailDir = 'src/shared/catalog/data/skill-details';
/**
 * 读取指定目录中符合前缀的资料分片并合并记录。
 * @param directory 资料目录。
 * @param prefix 文件名前缀。
 * @returns 测试使用的来源、图鉴或技能记录。
 */
function readShards(directory: string, prefix: string): TestRecord[] {
  return readdirSync(directory)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
    .flatMap((name) => JSON.parse(readFileSync(join(directory, name), 'utf8')) as TestRecord[]);
}

test('Wiki 技能图标可追溯且与技能名称、编号一致', () => {
  /**
   * sources 为来源条目；details 为各觉醒版本的技能详情。
   */
  const sources = readShards(sourceDir, 'skill-wiki-');
  const details = readShards(detailDir, 'skills-');
  assert.ok(sources.length > 0);
  for (const source of sources) {
    /**
     * bytes 为本地文件内容；技能资料可能包含多个觉醒版本。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      details.some((item) => item.id === source.skillId && item.name === source.name && item.icon),
    );
  }
});

test('图鉴截图核对的图标已关联并保留来源', () => {
  /**
   * sources 包含百羽凤凰火的参考素材与从游戏提取的已核对素材。
   */
  const sources = [
    ...readShards(sourceDir, 'skill-phoenix-'),
    ...readShards(sourceDir, 'skill-game-verified'),
  ];
  /**
   * details 是式神技能的全部觉醒版本。
   */
  const details = readShards(detailDir, 'skills-');
  assert.equal(sources.length, 15);
  for (const source of sources) {
    /**
     * bytes 用于核验本地图标与来源记录的一致性。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(details.some((item) => item.id === source.skillId && item.icon === source.local));
  }
});

test('SP 图鉴截图核对的游戏图标和技能资料一致', () => {
  /**
   * sources 是从游戏资源包提取并核对截图的 SP 图标来源。
   */
  const sources = readShards(sourceDir, 'skill-game-sp-');
  /**
   * details 为全部式神技能的参考资料。
   */
  const details = readShards(detailDir, 'skills-');
  assert.equal(sources.length, 149);
  assert.equal(new Set(sources.map((source) => source.skillId)).size, sources.length);
  for (const source of sources) {
    /**
     * bytes 是本地图片内容，用于核对文件完整性。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      details.some(
        (item) =>
          item.id === source.skillId &&
          item.name.trim() === source.skillName.trim() &&
          item.icon === source.local,
      ),
    );
  }
});

test('全部 SP 图鉴技能均有关联图标', () => {
  /**
   * catalog 是式神资料；heroes 和 details 为图鉴技能及其详情。
   */
  const catalogDir = 'src/shared/catalog/data/shikigami-catalog';
  const catalog: Record<string, { rarity: string }> = Object.assign(
    {},
    ...readdirSync(catalogDir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => JSON.parse(readFileSync(join(catalogDir, name), 'utf8'))),
  );
  const heroes = readShards(detailDir, 'heroes-');
  const details = readShards(detailDir, 'skills-');
  /**
   * spIds 是全部 SP 式神编号，expected 是这些式神的图鉴技能记录。
   */
  const spIds = new Set(
    Object.entries(catalog)
      .filter(([, item]) => item.rarity === 'SP')
      .map(([id]) => id),
  );
  const expected = heroes
    .filter((hero) => spIds.has(hero.heroId))
    .flatMap((hero) => hero.skills.map((skill) => ({ heroId: hero.heroId, ...skill })));
  assert.equal(spIds.size, 51);
  assert.equal(expected.length, 153);
  for (const skill of expected) {
    /**
     * detail 是与式神及技能编号一致的资料记录。
     */
    const detail = details.find(
      (item) => item.heroId === skill.heroId && item.id === skill.id && item.icon,
    );
    assert.ok(detail, `${skill.heroId}/${skill.id} 缺少图标`);
    assert.ok(readFileSync(join('public', detail.icon)).length > 100);
  }
});

test('SSR 图鉴图片和技能资料一一对应', () => {
  /**
   * sources 分别记录游戏资源包和截图裁切的已核对图标。
   */
  const sources = [
    ...readShards(sourceDir, 'skill-game-ssr-'),
    ...readShards(sourceDir, 'skill-capture-ssr'),
  ];
  /**
   * details 包含各觉醒状态下的技能资料。
   */
  const details = readShards(detailDir, 'skills-');
  assert.equal(sources.length, 192);
  assert.equal(new Set(sources.map((item) => item.hero)).size, 64);
  assert.equal(new Set(sources.map((item) => item.skillId)).size, 192);
  for (const source of sources) {
    /**
     * bytes 用于验证本地图标未损坏且来源记录一致。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      details.some(
        (item) =>
          item.id === source.skillId &&
          item.name.trim() === source.skillName.trim() &&
          item.icon === source.local,
      ),
    );
  }
});

test('SSR 图鉴包含四个觉醒后出现的技能', () => {
  /**
   * heroes 为未持有式神的图鉴技能清单。
   */
  const heroes = readShards(detailDir, 'heroes-');
  for (const [heroId, skillId] of [
    ['269', '2692'],
    ['259', '2592'],
    ['279', '2792'],
    ['561', '5612'],
  ]) {
    assert.ok(
      heroes.find((hero) => hero.heroId === heroId)?.skills.some((skill) => skill.id === skillId),
    );
  }
});

test('SR、R、N 和呱的已核对技能图标保留截图与资源来源', () => {
  /**
   * sources 保存本次截图核对的图标，details 保存各觉醒状态的技能资料。
   */
  const sources = readShards(sourceDir, 'skill-game-srn-gua-');
  const details = readShards(detailDir, 'skills-');
  assert.equal(sources.length, 9);
  for (const source of sources) {
    /**
     * bytes 是本地技能图标，截图仅包含技能区域。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(readFileSync(join(sourceDir, source.screenshot)).length > 100);
    assert.ok(
      details.some(
        (item) =>
          item.id === source.skillId &&
          item.name === source.skillName &&
          item.icon === source.local,
      ),
    );
  }
});

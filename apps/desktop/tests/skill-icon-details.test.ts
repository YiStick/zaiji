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

test('SR、R、N 和呱的截图图标均可追溯并已关联技能', () => {
  /**
   * sources 为截图裁切素材来源；details 包含各觉醒状态的技能资料。
   */
  const sources = readShards(sourceDir, 'skill-capture-srng-');
  const details = readShards(detailDir, 'skills-');
  assert.equal(sources.length, 333);
  for (const source of sources) {
    /**
     * bytes 为客户端使用的本地图标。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      details.some(
        (item) =>
          item.heroId === source.heroId &&
          item.id === source.skillId &&
          item.name === source.skillName &&
          item.icon === source.local,
      ),
    );
  }
});

test('露琪亚三项技能及头像可展示并保留来源', () => {
  /**
   * sources 为截图核对后的游戏素材；details 与 heroes 为技能及图鉴资料。
   */
  const sources = readShards(sourceDir, 'skill-game-rukia');
  const details = readShards(detailDir, 'skills-');
  const hero = readShards(detailDir, 'heroes-').find((item) => item.heroId === '336');
  assert.ok(hero);
  assert.deepEqual(
    hero.skills.map((skill) => skill.id),
    ['3361', '3362', '3363'],
  );
  assert.equal(sources.length, 3);
  for (const source of sources) {
    /**
     * bytes 用于验证本地图标与记录一致。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      details.some(
        (item) => item.heroId === '336' && item.id === source.skillId && item.icon === source.local,
      ),
    );
  }
  assert.ok(readFileSync('public/assets/shikigami/336.png').length > 100);
});

test('联动技能图标与本作资料和素材来源一致', () => {
  /**
   * sources 是游戏资源或 Wiki 对照记录；details 是角色技能参考资料。
   */
  const sources = [
    ...readShards(sourceDir, 'skill-game-collaboration-'),
    ...readShards(sourceDir, 'skill-collaboration-wiki-'),
  ];
  const details = readShards(detailDir, 'skills-');
  assert.equal(sources.length, 69);
  for (const source of sources) {
    /**
     * bytes 为客户端图标，校验值可发现素材替换或损坏。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      details.some(
        (item) =>
          item.heroId === source.heroId &&
          item.id === source.skillId &&
          item.name === source.skillName &&
          item.icon === source.local,
      ),
    );
  }
});

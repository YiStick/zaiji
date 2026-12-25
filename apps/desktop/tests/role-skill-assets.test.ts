/**
 * @file 检查阴阳师与英杰技能参考资料和素材的完整性。
 */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'vitest';

/** 角色技能资料或图片来源记录中供校验使用的字段。 */
interface TestRecord {
  /** 角色编号。 */
  heroId: string;
  /** 来源记录中的角色编号。 */
  roleId: string;
  /** 技能编号。 */
  id: string;
  /** 来源记录中的技能编号。 */
  skillId: string;
  /** 技能图标路径。 */
  icon: string;
  /** 来源记录中的本地图片路径。 */
  local: string;
  /** 图片校验值。 */
  sha256: string;
}

/**
 * 目录保存角色技能资料、图片来源及客户端素材。
 */
const detailDir = 'src/shared/catalog/data/role-skill-details';
const sourceDir = 'docs/image-sources';
/**
 * 从目录中读取指定前缀的 JSON 资料分片。
 * @param dir 资料目录。
 * @param prefix 文件名前缀。
 * @returns 合并后的资料记录。
 */
function readRows(dir: string, prefix: string): TestRecord[] {
  return readdirSync(dir)
    .filter((name) => name.startsWith(prefix) && name.endsWith('.json'))
    .flatMap((name) => JSON.parse(readFileSync(join(dir, name), 'utf8')) as TestRecord[]);
}

test('六位角色的技能说明和已确认素材可追溯', () => {
  /**
   * skills 是技能资料；sources 是可追溯的两类已确认图片。
   */
  const skills = readRows(detailDir, 'skills-');
  const sources = [
    ...readRows(sourceDir, 'role-skill-web-'),
    ...readRows(sourceDir, 'role-skill-game'),
    ...readRows(sourceDir, 'role-skill-official'),
    ...readRows(sourceDir, 'role-skill-network-game'),
    ...readRows(sourceDir, 'role-skill-weibo-game'),
    ...readRows(sourceDir, 'role-skill-user-qingming'),
  ];
  assert.equal(new Set(skills.map((skill) => skill.heroId)).size, 6);
  assert.equal(skills.length, 48);
  assert.equal(sources.length, 48);
  for (const source of sources) {
    /**
     * bytes 为本地图片，校验值确保素材与来源一致。
     */
    const bytes = readFileSync(join('public', source.local));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), source.sha256);
    assert.ok(
      skills.some(
        (skill) =>
          skill.heroId === source.roleId &&
          skill.id === source.skillId &&
          skill.icon === source.local,
      ),
    );
  }
});

test('源赖光八项技能（含 1505 无畏）资料、名称目录与本地图标完整', () => {
  /** catalogNames 为技能名称目录；minamotoSkills 为源赖光的全部角色技能资料。 */
  const catalogNames = JSON.parse(
    readFileSync('src/shared/catalog/data/skill-catalog/001.json', 'utf8'),
  ) as Record<string, Record<string, string>>;
  const minamotoSkills = readRows(detailDir, 'skills-').filter((skill) => skill.heroId === '15');
  const expectedIds = ['1501', '1502', '1503', '1504', '1505', '1506', '1507', '1508'];
  assert.deepEqual(minamotoSkills.map((skill) => skill.id).sort(), expectedIds);
  assert.equal(catalogNames['15']?.['1505'], '无畏');
  const fearless = minamotoSkills.find((skill) => skill.id === '1505');
  assert.ok(fearless?.icon);
  assert.ok(readFileSync(join('public', fearless.icon)).length > 100);
});

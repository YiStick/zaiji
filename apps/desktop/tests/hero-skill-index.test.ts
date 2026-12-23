/** @file 验证技能分片索引来自实际 heroId，缺失或损坏资料不能静默进入构建。 */
import {
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { buildHeroSkillIndex } from '../tools/hero-skill-index';

/** directories 仅记录本文件创建的平铺测试目录，清理不递归删除其他内容。 */
const directories: string[] = [];

/**
 * 创建只含可控文本分片的临时资料目录。
 * @param files 文件名与完整文本，包含故意损坏的验证样本。
 * @returns 本轮独立目录，结束后仅删除其中的普通文件。
 */
function fixtures(files: Record<string, string>): string {
  /** directory 位于系统临时目录；name/content 分别为测试文件名及其文本。 */
  const directory = mkdtempSync(join(tmpdir(), 'zaiji-skill-index-'));
  directories.push(directory);
  for (const [name, content] of Object.entries(files))
    writeFileSync(join(directory, name), content);
  return directory;
}

afterEach(() => {
  for (const directory of directories.splice(0)) {
    for (const file of readdirSync(directory)) unlinkSync(join(directory, file));
    rmdirSync(directory);
  }
});

it('按真实编号索引混合分片并去重，忽略图鉴和其他文件，维持分片顺序', () => {
  /** directory 的文件次序与式神编号故意不同，不能依据文件号推测角色。 */
  const directory = fixtures({
    'skills-002.json': '[{"heroId":"360"},{"heroId":"611"},{"heroId":"360"}]',
    'skills-001.json': '[{"heroId":360}]',
    'heroes-001.json': '[{"heroId":"999"}]',
    '其他.txt': 'ignored',
  });
  expect(buildHeroSkillIndex(directory)).toEqual({
    360: ['./data/skill-details/skills-001.json', './data/skill-details/skills-002.json'],
    611: ['./data/skill-details/skills-002.json'],
  });
});

it('格式错误、非数组和缺少有效编号的资料会阻止生成索引', () => {
  /** directory 中同一测试文件分别替换为三类损坏内容。 */
  const directory = fixtures({ 'skills-001.json': 'not-json' });
  expect(() => buildHeroSkillIndex(directory)).toThrow();
  for (const content of ['{}', '[null]', '[{}]', '[{"heroId":"bad"}]', '[{"heroId":false}]']) {
    writeFileSync(join(directory, 'skills-001.json'), content);
    expect(() => buildHeroSkillIndex(directory)).toThrow();
  }
});

it('实际资料中每个式神都能索引回自身的全部分片，不混入其他式神', () => {
  /** directory 与 index 使用真实维护资料，只读核对全部分片的实际所属编号。 */
  const directory = 'src/shared/catalog/data/skill-details';
  const index = buildHeroSkillIndex(directory);
  for (const file of readdirSync(directory).filter((name) => /^skills-\d+\.json$/.test(name))) {
    /** records 是本地可控参考资料，直接检查其 heroId 与索引的关系。 */
    const records = JSON.parse(readFileSync(join(directory, file), 'utf8')) as { heroId: string }[];
    for (const record of records)
      expect(index[record.heroId]).toContain(`./data/skill-details/${file}`);
  }
  for (const [id, paths] of Object.entries(index)) {
    for (const file of paths) {
      /** records 来自索引指定分片，必须实际包含该式神。 */
      const records = JSON.parse(readFileSync(`src/shared/catalog/${file}`, 'utf8')) as {
        heroId: string;
      }[];
      expect(records.some((record) => String(record.heroId) === id)).toBe(true);
    }
  }
});

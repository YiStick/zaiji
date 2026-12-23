/** @file 从原始技能资料生成式神到分片的索引，不改写资料或依赖编号推测分片。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/**
 * 根据每份资料的实际 heroId 建立可供按需加载的索引。
 * @param directory 原始 skills-*.json 所在目录。
 * @returns 式神编号对应的相对导入路径；同一分片只登记一次。
 */
export function buildHeroSkillIndex(directory: string): Record<string, string[]> {
  /** index 为最终索引；files 固定排序，使构建和原有技能版本次序一致。 */
  const index: Record<string, string[]> = {};
  const files = readdirSync(directory)
    .filter((file) => /^skills-\d+\.json$/.test(file))
    .sort();
  for (const file of files) {
    /** records 为尚未验证的 JSON；ids 去重当前分片实际包含的式神编号。 */
    const records: unknown = JSON.parse(readFileSync(join(directory, file), 'utf8'));
    const ids = new Set<string>();
    if (!Array.isArray(records)) throw new Error(`技能分片必须是数组：${file}`);
    for (const record of records as unknown[]) {
      if (
        !record ||
        typeof record !== 'object' ||
        !('heroId' in record) ||
        (typeof record.heroId !== 'string' && typeof record.heroId !== 'number') ||
        !/^\d+$/.test(String(record.heroId))
      ) {
        throw new Error(`技能分片缺少有效式神编号：${file}`);
      }
      ids.add(String(record.heroId));
    }
    for (const id of ids) (index[id] ??= []).push(`./data/skill-details/${file}`);
  }
  return index;
}

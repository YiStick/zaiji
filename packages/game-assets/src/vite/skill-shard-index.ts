/** @file 构建期从原始技能分片生成式神到分片路径的只读索引（严守 unknown 校验）。 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * 根据每份技能分片的真实 heroId 建立按需加载映射表，不依据编号猜测分片。
 * @param directory 存放 skills-*.json 的目录路径。
 * @returns 式神编号到相对分片路径列表的映射。
 */
export function buildHeroSkillShardIndex(
  directory: string,
): Record<string, string[]> {
  const index: Record<string, string[]> = {};
  const files = readdirSync(directory)
    .filter((file) => /^skills-\d+\.json$/.test(file))
    .sort();

  for (const file of files) {
    const raw: unknown = JSON.parse(
      readFileSync(join(directory, file), "utf8"),
    );
    if (!Array.isArray(raw)) {
      throw new Error(`技能分片必须是数组：${file}`);
    }
    const ids = new Set<string>();
    for (const record of raw as unknown[]) {
      if (
        !record ||
        typeof record !== "object" ||
        !("heroId" in record) ||
        (typeof record.heroId !== "string" &&
          typeof record.heroId !== "number") ||
        !/^\d+$/.test(String(record.heroId))
      ) {
        throw new Error(`技能分片缺少有效式神编号：${file}`);
      }
      ids.add(String(record.heroId));
    }
    for (const id of ids) {
      (index[id] ??= []).push(`./data/skill-details/${file}`);
    }
  }
  return index;
}

/**
 * @file 合并式神图鉴与 Wiki 上线日期，编号为游戏内部式神类型编号。
 * shards 和 dateShards 分别为式神资料及上线日期分片。
 */
import type { CharacterCatalogEntry } from '../types/character-types';

/** shards 是按式神编号索引的资料分片。 */
const shards = import.meta.glob<Record<string, CharacterCatalogEntry>>(
  './data/shikigami-catalog/*.json',
  { eager: true, import: 'default' },
);
/** dateShards 是上线日期资料分片。 */
const dateShards = import.meta.glob<Array<{ id: string; date: string | null }>>(
  './data/release-dates/*.json',
  { eager: true, import: 'default' },
);
/**
 * catalog 是式神编号索引；dateRecords 是带来源标题的上线日期记录。
 */
export const shikigamiCatalog: Record<string, CharacterCatalogEntry> = Object.assign(
  {},
  ...Object.values(shards),
);
const dateRecords = Object.values(dateShards).flat();
for (const record of dateRecords) {
  if (shikigamiCatalog[record.id]) shikigamiCatalog[record.id].releaseDate = record.date;
}

/**
 * 按式神编号解析图鉴登记的本地头像路径（兼容 .png 与 .webp 等不同扩展名）。
 * @param heroId 游戏内部式神类型编号。
 * @returns 头像静态路径。
 */
export function resolveShikigamiAvatar(heroId: string | number): string {
  const key = String(heroId);
  return shikigamiCatalog[key]?.avatar ?? `/assets/shikigami/${key}.png`;
}

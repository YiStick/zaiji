/** @file 定义外观资料的构建传输格式，并完整还原名称、标签和原始图片地址。 */
import type { AppearanceEntry } from './catalog';

/** 固定列顺序仅用于构建产物，原始 JSON 仍保留完整字段和来源。 */
export type PackedAppearanceRow = [
  /** 外观编号、分类和名称。 */
  id: string,
  kind: AppearanceEntry['kind'],
  name: string,
  /** 所属角色、类别和官方标签；空值保持原样。 */
  ownerName: string | null,
  category: string | null,
  tags: string[] | null,
  /** 图片目录索引与剩余地址；null 表示没有原始图片地址。 */
  image: [number, string] | null,
  /** 资料中的可收集标记，不代表账号持有。 */
  collectible: boolean,
];

/** 已由构建工具校验的外观资料，不从外部网络读取此格式。 */
export interface PackedAppearanceCatalog {
  /** 图片地址的共用目录，按首次出现顺序登记。 */
  imagePrefixes: string[];
  /** 与原始分片顺序一致的外观记录。 */
  rows: PackedAppearanceRow[];
}

/**
 * 完整还原构建时去重的字段和地址，不删除来源或改变空值。
 * @param packed 由构建插件生成并校验的本地资料。
 * @returns 与原始资料逐条一致的外观列表。
 */
export function unpackAppearanceCatalog(packed: PackedAppearanceCatalog): AppearanceEntry[] {
  return packed.rows.map(([id, kind, name, ownerName, category, tags, image, collectible]) => ({
    id,
    kind,
    name,
    ownerName,
    category,
    tags,
    imageSource: image === null ? null : packed.imagePrefixes[image[0]] + image[1],
    collectible,
  }));
}

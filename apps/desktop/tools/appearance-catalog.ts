/** @file 校验原始外观资料并消除构建数据中的重复字段及图片地址前缀。 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { AppearanceEntry } from '../src/features/appearance/catalog.ts';
import type {
  PackedAppearanceCatalog,
  PackedAppearanceRow,
} from '../src/features/appearance/packed-catalog.ts';

/** 原始资料明确提供全部八个字段，新增或缺失字段必须更新构建规则。 */
const fields = [
  'id',
  'kind',
  'name',
  'ownerName',
  'category',
  'tags',
  'imageSource',
  'collectible',
];

/**
 * 校验当前资料格式，避免紧凑转换静默丢失字段或把错误数据当成空值。
 * @param value 单条未知原始 JSON。
 * @returns 校验完成的完整外观记录。
 */
function validateEntry(value: unknown): Required<AppearanceEntry> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('外观记录必须是对象');
  /** entry 为待校验字段；keys 用于拒绝未知字段以及缺失字段。 */
  const entry = value as Record<string, unknown>;
  const keys = Object.keys(entry);
  if (
    keys.length !== fields.length ||
    fields.some((field) => !Object.hasOwn(entry, field)) ||
    keys.some((key) => !fields.includes(key))
  )
    throw new Error('外观资料字段发生变化，请更新构建格式');
  if (
    typeof entry.id !== 'string' ||
    typeof entry.name !== 'string' ||
    typeof entry.kind !== 'string' ||
    !['skin', 'frame', 'yard', 'battle'].includes(entry.kind) ||
    typeof entry.collectible !== 'boolean'
  ) {
    throw new Error('外观编号、名称、分类或收集标记格式异常');
  }
  for (const field of ['ownerName', 'category', 'imageSource']) {
    if (entry[field] !== null && typeof entry[field] !== 'string')
      throw new Error(`外观字段格式异常：${field}`);
  }
  if (
    entry.tags !== null &&
    (!Array.isArray(entry.tags) ||
      !(entry.tags as unknown[]).every((tag) => typeof tag === 'string'))
  )
    throw new Error('外观标签必须是字符串数组或空值');
  return entry as unknown as Required<AppearanceEntry>;
}

/**
 * 使用固定列顺序和共用图片目录生成较小的离线传输数据，原文件不变。
 * @param directory 原始外观 JSON 分片目录。
 * @returns 保持原始记录顺序和全部字段的构建资料。
 */
export function packAppearanceCatalog(directory: string): PackedAppearanceCatalog {
  /** imagePrefixes、prefixIds 按首次出现顺序登记地址目录，rows 保存资料记录。 */
  const imagePrefixes: string[] = [];
  const prefixIds = new Map<string, number>();
  const rows: PackedAppearanceRow[] = [];
  /** files 与原有 glob 合并顺序一致，不按推测的外观编号重排。 */
  const files = readdirSync(directory)
    .filter((file) => file.endsWith('.json'))
    .sort();
  for (const file of files) {
    /** records 为当前分片的未知内容；record 为尚未验证的单条记录。 */
    const records: unknown = JSON.parse(readFileSync(join(directory, file), 'utf8'));
    if (!Array.isArray(records)) throw new Error(`外观资料必须是数组：${file}`);
    for (const record of records as unknown[]) {
      /** entry 已完整校验；image 保留空值，或编码原始地址的目录和尾部。 */
      const entry = validateEntry(record);
      let image: [number, string] | null = null;
      if (entry.imageSource !== null) {
        /** split、prefix 不解析或规范化 URL，查询参数、转义和相对地址均保持原文。 */
        const split = entry.imageSource.lastIndexOf('/') + 1;
        const prefix = entry.imageSource.slice(0, split);
        /** id 为已有目录索引，没有登记时按本次出现顺序追加。 */
        let id = prefixIds.get(prefix);
        if (id === undefined) {
          id = imagePrefixes.length;
          prefixIds.set(prefix, id);
          imagePrefixes.push(prefix);
        }
        image = [id, entry.imageSource.slice(split)];
      }
      rows.push([
        entry.id,
        entry.kind,
        entry.name,
        entry.ownerName,
        entry.category,
        entry.tags,
        image,
        entry.collectible,
      ]);
    }
  }
  return { imagePrefixes, rows };
}

/**
 * 提取所有已核实存在本地图标的头像框编号列表，供首屏角色头像解析按极小体积加载。
 * @param directory 原始外观 JSON 分片目录。
 * @returns 所有含图片资源的头像框编号数组。
 */
export function extractFrameIds(directory: string): string[] {
  return packAppearanceCatalog(directory)
    .rows.filter((row) => row[1] === 'frame' && row[6] !== null)
    .map((row) => row[0]);
}

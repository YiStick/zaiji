/** @file 统一构建并导出御魂套装编号、名称、属性方向、首领与助势只读索引，供跨模块复用。 */
import soulCatalog from './data/soul-catalog.json';
import { suitDirections } from './soul-directions';

/** 套装编号到官方标准名称的无原型只读字典，从根源阻断 Object.prototype 原型键穿透。 */
export const suitNameById: Readonly<Record<string, string>> = Object.freeze(
  Object.assign(Object.create(null) as Record<string, string>, soulCatalog),
);

/** 首领御魂名称集合，供 O(1) 判定替代线性数组扫描。 */
export const bossSuitNames: ReadonlySet<string> = new Set(suitDirections['首领御魂']);

/** 助势御魂名称集合，供 O(1) 判定替代线性数组扫描。 */
export const assistSuitNames: ReadonlySet<string> = new Set(suitDirections['助势御魂']);

/** 套装编号到唯一属性方向的反查映射。 */
const directionById = new Map<string, string>();
/** 属性方向到对应套装编号集合的索引。 */
const idsByDirection = new Map<string, ReadonlySet<string>>();

for (const [direction, names] of Object.entries(suitDirections)) {
  /** nameSet 用于按名称归属编号，idSet 收集该方向下全部套装编号。 */
  const nameSet = new Set(names);
  const idSet = new Set<string>();
  for (const [id, name] of Object.entries(suitNameById)) {
    if (!nameSet.has(name)) continue;
    directionById.set(id, direction);
    idSet.add(id);
  }
  idsByDirection.set(direction, idSet);
}

/** 套装编号到属性方向的只读映射。 */
export const suitDirectionById: ReadonlyMap<string, string> = directionById;

/** 属性方向到套装编号集合的只读映射。 */
export const suitIdsByDirection: ReadonlyMap<string, ReadonlySet<string>> = idsByDirection;

/** 空编号集合，避免未知方向查询重复分配 Set。 */
export const EMPTY_SUIT_ID_SET: ReadonlySet<string> = new Set<string>();

/** 首领御魂套装编号集合。 */
export const bossSuitIds: ReadonlySet<string> = idsByDirection.get('首领御魂') ?? EMPTY_SUIT_ID_SET;

/** 助势御魂套装编号集合。 */
export const assistSuitIds: ReadonlySet<string> =
  idsByDirection.get('助势御魂') ?? EMPTY_SUIT_ID_SET;

/**
 * 查询御魂套装标准名称。
 * @param suitId 套装编号。
 * @param fallback 未命中目录时的兜底文案。
 * @returns 官方名称或兜底文本。
 */
export function suitNameOf(
  suitId: string | number | null | undefined,
  fallback = '未知御魂',
): string {
  if (suitId == null) return fallback;
  const key = String(suitId);
  return Object.hasOwn(suitNameById, key) ? suitNameById[key] : fallback;
}

/**
 * 判断套装编号是否属于首领御魂。
 * @param suitId 字符串形式的套装编号。
 * @returns 是否为首领御魂。
 */
export function isBossSuitId(suitId: string): boolean {
  return bossSuitIds.has(suitId);
}

/**
 * 判断套装编号是否属于助势御魂。
 * @param suitId 字符串形式的套装编号。
 * @returns 是否为助势御魂。
 */
export function isAssistSuitId(suitId: string): boolean {
  return assistSuitIds.has(suitId);
}

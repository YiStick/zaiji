/** @file 统一解析御魂名称与离线图标，旧快照仅有名称时也使用同一无原型目录核对，阻断原型键穿透。 */
import { suitNameById } from '../../shared/catalog/soul-suit-index';
import type { SoulRecord } from '../../shared/types/account-types';

/** suitIds 支持按已核实标准中文名反查套装编号，不对未知名称或原型键构造素材地址。 */
const suitIds = new Map(Object.entries(suitNameById).map(([id, name]) => [name, id]));

/**
 * 解析御魂展示名称与本地图标地址。
 * @param soul 原始御魂记录或仅含 `name` / `suitId` 的展示切片。
 * @returns 规范展示名称与已核实的本地图标路径（未知套装保持 `null` 占位）。
 */
export function soulDisplayIdentity(soul: Pick<SoulRecord, 'name' | 'suitId'>): {
  name: string;
  soulIcon: string | null;
} {
  const key = soul.suitId != null ? String(soul.suitId) : '';
  const catalogName = key && Object.hasOwn(suitNameById, key) ? suitNameById[key] : undefined;
  const name = soul.name || catalogName || '未识别御魂';
  const id = catalogName ? key : suitIds.get(soul.name ?? '');
  return { name, soulIcon: id ? `/assets/souls/${id}.png` : null };
}

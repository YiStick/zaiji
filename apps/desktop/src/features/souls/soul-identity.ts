/** @file 统一解析御魂名称与离线图标，旧快照仅有名称时也使用同一目录核对。 */
import type { SoulRecord } from '../../shared/types/account-types';
import soulCatalog from '../../shared/catalog/data/soul-catalog.json';

/** catalog 与 suitIds 分别支持编号和已核实名称，不对未知名称构造素材地址。 */
const catalog: Readonly<Record<string, string>> = soulCatalog;
const suitIds = new Map(Object.entries(catalog).map(([id, name]) => [name, id]));

/** 解析展示身份。@param soul 原始御魂或仅供展示的字段。@returns 名称与可核实的本地图标，未知保持占位。 */
export function soulDisplayIdentity(soul: Pick<SoulRecord, 'name' | 'suitId'>) {
  const catalogName = catalog[String(soul.suitId)];
  const name = soul.name || catalogName || '未识别御魂';
  const id = catalogName ? String(soul.suitId) : suitIds.get(soul.name ?? '');
  return { name, soulIcon: id ? `/assets/souls/${id}.png` : null };
}

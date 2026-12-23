/** @file 按预设契灵实例关联同次库存，区分无需、未读取及已丢失的契灵记录。 */
import type { HunlingRecord } from '../../../shared/types/account-types';
import type { TeamPreset } from '../../../shared/types/team-preset-types';
import catalog from '../../../shared/catalog/data/contract-spirits.json';

/** 契灵名称来自已核对资料，不用类型编号替代实例绑定。 */
const definitions: Readonly<Record<string, { name: string; desc: string }>> = catalog;

/** 阴阳师的预设契灵资料，未读取不能误显示成无需。 */
export type PresetHunling =
  | { readonly status: 'none' | 'unread' | 'missing' }
  | { readonly status: 'ready'; readonly record: HunlingRecord };

/** 关联预设契灵。@param team 当前队伍。@param inventory 同次读取的契灵库存，null 表示未读取。@returns 具体实例或明确状态，不回退当前契灵。 */
export function resolvePresetHunling(
  team: TeamPreset,
  inventory: ReadonlyMap<string, HunlingRecord> | null,
): PresetHunling {
  if (team.hunlingUid === undefined) return { status: 'unread' };
  if (team.hunlingUid === null) return { status: 'none' };
  if (inventory === null) return { status: 'unread' };
  /** record 只按预设实例编号匹配，不取库存中同类型的另一只。 */
  const record = inventory.get(team.hunlingUid);
  return record ? { status: 'ready', record } : { status: 'missing' };
}

/** 返回契灵真实名称。@param record 预设关联出的具体契灵。@returns 游戏名称或资料名称，未识别时明确提示。 */
export function presetHunlingName(record: HunlingRecord): string {
  return record.name || definitions[String(record.id)]?.name || '未知契灵';
}

/** 获取已核实契灵的静态素材。@param record 当前契灵实例。@returns 对应品种与绮彩外观的素材，未知品种为空。 */
export function presetHunlingImage(record: HunlingRecord): string | null {
  if (!/^(100|101|102|103|104|105|106|107)$/.test(String(record.id))) return null;
  return `/assets/hunlings/${record.id}-${record.shiny === true ? 'shiny-transparent' : 'game'}.png`;
}

/** @file 将完整预设套装转换为图标及真实件数，缺失或未知资料不猜测图标。 */
import soulCatalog from '../../../shared/catalog/data/soul-catalog.json';
import { equipmentPattern, equipmentSummary } from './preset-equipment';
import type { PresetMember } from './preset-members';

/** 只使用已有本地素材目录中的套装名称与编号。 */
const catalog: Readonly<Record<string, string>> = soulCatalog;
const suitIds = new Map(Object.entries(catalog).map(([id, name]) => [name, id]));

/** 一种已核实套装的图标和实际装备件数。 */
interface PresetEquipmentSet {
  /** 原始套装名及离线素材逻辑地址。 */
  readonly name: string;
  readonly icon: string;
  /** 实际件数，不能把四件套加散件误画成六件同套。 */
  readonly count: number;
}

/** 提取摘要中的主要套装。@param member 当前预设成员。@returns 可核实图标的套装，不把散件伪造为套装。 */
export function equipmentSetItems(member: PresetMember): PresetEquipmentSet[] {
  if (member.loadout?.source !== 'preset' || member.missingSouls > 0) return [];
  if (equipmentPattern(member) === '套装类型未核实') return [];
  return equipmentSummary(member)
    .split(' · ')
    .flatMap((name) => {
      /** id 只接受已核对目录；count 按预设内真实记录统计，不补齐至六件。 */
      const id = suitIds.get(name);
      if (!id) return [];
      const count = member.souls.filter(
        (soul) => (catalog[String(soul.suitId)] ?? soul.name) === name,
      ).length;
      return count ? [{ name, count, icon: `/assets/souls/${id}.png` }] : [];
    });
}

/** 按完整语义分段组合类型。@param pattern 已核实组合说明。@returns 不拆散汉字或数字关系的短标签。 */
export function equipmentPatternParts(pattern: string): string[] {
  /** missing 保留实际缺失数量，短标签不拆出孤立汉字。 */
  const missing = /^(\d+) 件御魂未找到$/.exec(pattern);
  if (missing) return ['缺失', `${missing[1]}件`];
  if (pattern === '套装类型未核实') return ['类型', '未核实'];
  if (pattern === '超过六个位置') return ['位置', '异常'];
  if (pattern === '三套首领') return ['2+2+2'];
  if (pattern === '同套4+2') return ['同套', '4+2'];
  if (pattern === '4+2散件') return ['4+2', '散件'];
  return pattern.split('＋').filter(Boolean);
}

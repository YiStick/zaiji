/** @file 归纳御魂套装文字与二四六号位主属性，不把缺失御魂误报成未装备。 */
import { soulPosition } from '../../souls/souls';
import type { PresetMember } from './preset-members';
import { summarizeSoulCombination } from './soul-combination';

/** 主属性简称只用于卡片概要，浮层保留完整原始属性。 */
const mainAttributeNames: Readonly<Record<string, string>> = {
  attackAdditionVal: '攻击',
  attackAdditionRate: '攻',
  defenseAdditionVal: '防御',
  defenseAdditionRate: '防',
  maxHpAdditionVal: '生命',
  maxHpAdditionRate: '生',
  speedAdditionVal: '速',
  critRateAdditionVal: '暴',
  critPowerAdditionVal: '爆',
  debuffEnhance: '命',
  debuffResist: '抗',
};

/** 生成预设御魂概要。@param member 当前成员及其预设装备。@returns 套装名称、无御魂或读取状态。 */
export function equipmentSummary(member: PresetMember): string {
  if (member.loadout?.source === 'none' || member.loadout?.source === 'current') return '无御魂';
  if (!member.loadout || member.loadout.source === 'unknown' || member.loadout.uids === null)
    return '御魂未读取';
  if (!member.loadout.uids.some((uid) => uid !== null)) return '无御魂';
  if (member.missingSouls > 0) return '御魂记录不完整';
  return summarizeSoulCombination(member.souls).name;
}

/** 说明搭配结构。@param member 预设成员。@returns 仅从完整预设得到的组合类型或缺失原因。 */
export function equipmentPattern(member: PresetMember): string {
  if (member.missingSouls > 0) return `${member.missingSouls} 件御魂未找到`;
  if (member.loadout?.source !== 'preset' || member.loadout.uids === null) return '';
  return summarizeSoulCombination(member.souls).pattern;
}

/** 提取二四六号位主属性。@param member 当前成员装备。@returns 简短属性文字。 */
export function equipmentMainAttributes(member: PresetMember): string {
  return [2, 4, 6]
    .map((position) => {
      /** soul、key 只来自当前已关联御魂；缺失号位显示未知。 */
      const soul = member.souls.find((item) => soulPosition(item.equipId) === position);
      const key = soul?.baseAttrs ? Object.keys(soul.baseAttrs)[0] : undefined;
      return key ? (mainAttributeNames[key] ?? key) : '—';
    })
    .join('/');
}
